import { HalfFloatType, LinearFilter, Mesh, OrthographicCamera, Scene, ShaderMaterial, Vector2, WebGLRenderTarget, type WebGLRenderer } from "three";
import type { LazyPass } from "./post";
import { FULLSCREEN_VERT, fullScreenTriangle } from "./shaders";

/** Depth of field (spec 6.4), loaded after the first frame: sharp from the pose's focus distance to as
    far as it is deep, softer behind that and in front of it. `far` and `near` scale the blur behind and in front; `radius` is the
    widest blur, in pixels of the blur's own (half-size) target. */
export const DOF = { far: 0.7, near: 0.35, radius: 6, sky: 0.2 };
/** Below this circle of confusion a pixel is drawn wholly sharp; from `SOFT` up, wholly blurred. */
export const SHARP = 0.06;
const SOFT = 0.45;

/** The circle of confusion for a point `z` metres away with all sharp from `focus` to `deep` metres: signed,
    behind +, in front −, within −1…1. The shader's formula (below), for the tests. */
export function cocAt(z: number, focus: number, deep = focus): number {
  const c = z < focus ? (z - focus) / z : Math.max(0, z - deep) / z;
  return c > 0 ? Math.min(c * DOF.far, 1) : Math.max(c * DOF.near, -1);
}

/** 16 taps on a golden-angle (Vogel) disc, as offsets within the unit circle. */
const TAPS = Array.from({ length: 16 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 16);
  const a = i * 2.399963229728653;
  return [r * Math.cos(a), r * Math.sin(a)] as const;
});

/* The circle of confusion, signed (behind the focus +, in front −), from the scene's depth. */
const COC = /* glsl */ `
  uniform sampler2D tDepth;
  uniform float uNear;
  uniform float uFar;
  uniform vec2 uFocus;
  uniform vec2 uBlur;
  uniform float uSky;
  float coc(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    // The black behind it all writes no depth: it gets a light, fixed blur.
    if (d > 0.99999) return uSky;
    float z = (uNear * uFar) / (uFar - d * (uFar - uNear));
    float c = z < uFocus.x ? (z - uFocus.x) / z : max(0.0, z - uFocus.y) / z;
    return c > 0.0 ? min(c * uBlur.x, 1.0) : max(c * uBlur.y, -1.0);
  }`;

/* Half size: the colour, and its circle of confusion in alpha. */
const PREP = /* glsl */ `
  #define PASS_DOF
  uniform sampler2D tColor;
  varying vec2 vUv;
  ${COC}
  void main() {
    gl_FragColor = vec4(texture2D(tColor, vUv).rgb, coc(vUv));
  }`;

/* Half size: a gather over the disc. A tap spreads onto this pixel only as far as its own blur reaches,
   and a tap behind this pixel no further than this pixel's own blur, so the sharp car doesn't
   bleed into the soft distance, nor the distance onto the car. */
const BLUR = /* glsl */ `
  uniform sampler2D tPrep;
  uniform vec2 uTexel;
  uniform float uRadius;
  uniform vec2 uTaps[16];
  varying vec2 vUv;
  void main() {
    vec4 centre = texture2D(tPrep, vUv);
    vec3 sum = centre.rgb;
    float weight = 1.0;
    for (int i = 0; i < 16; i++) {
      vec2 o = uTaps[i] * uRadius;
      vec4 s = texture2D(tPrep, vUv + o * uTexel);
      float reach = (s.a < 0.0 ? -s.a : min(s.a, abs(centre.a))) * uRadius;
      float w = smoothstep(length(o) - 1.0, length(o), reach);
      sum += s.rgb * w;
      weight += w;
    }
    gl_FragColor = vec4(sum / weight, centre.a);
  }`;

/* Full size: the sharp scene where it's in focus, the blur where it isn't. */
const MIX = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tBlurred;
  varying vec2 vUv;
  ${COC}
  void main() {
    vec3 sharp = texture2D(tColor, vUv).rgb;
    vec3 soft = texture2D(tBlurred, vUv).rgb;
    gl_FragColor = vec4(mix(sharp, soft, smoothstep(${SHARP.toFixed(3)}, ${SOFT.toFixed(3)}, abs(coc(vUv)))), 1.0);
  }`;

const cocUniforms = () => ({
  tDepth: { value: null },
  uNear: { value: 0.1 },
  uFar: { value: 1000 },
  uFocus: { value: new Vector2(50, 50) },
  uBlur: { value: new Vector2(DOF.far, DOF.near) },
  uSky: { value: DOF.sky },
});
const material = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
  new ShaderMaterial({ uniforms, vertexShader: FULLSCREEN_VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });

/** The pass. `scale` is the blur's size against the screen: half on the medium tier, whole on the high. */
export function createDof(renderer: WebGLRenderer, scale = 0.5): LazyPass {
  const target = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const prepTarget = target();
  const blurTarget = target();
  const outTarget = target();
  const prep = material(PREP, { tColor: { value: null }, ...cocUniforms() });
  const blur = material(BLUR, { tPrep: { value: prepTarget.texture }, uTexel: { value: new Vector2() }, uRadius: { value: DOF.radius }, uTaps: { value: TAPS.map(([x, y]) => new Vector2(x, y)) } });
  const mix = material(MIX, { tColor: { value: null }, tBlurred: { value: blurTarget.texture }, ...cocUniforms() });
  const quad = new Mesh(fullScreenTriangle(), prep);
  quad.frustumCulled = false;
  const scene = new Scene().add(quad);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const draw = (m: ShaderMaterial, t: WebGLRenderTarget) => {
    quad.material = m;
    renderer.setRenderTarget(t);
    renderer.render(scene, camera);
  };

  return {
    name: "dof",
    materials: [prep, blur, mix],
    render({ camera: view, color, depth, frame }) {
      for (const m of [prep, mix]) {
        const u = m.uniforms;
        u.tDepth.value = depth;
        u.uNear.value = view.near;
        u.uFar.value = view.far;
        (u.uFocus.value as Vector2).set(frame.focus, Math.max(frame.focus, frame.deep ?? 0));
      }
      prep.uniforms.tColor.value = color;
      mix.uniforms.tColor.value = color;
      draw(prep, prepTarget);
      draw(blur, blurTarget);
      draw(mix, outTarget);
      return outTarget.texture;
    },
    resize(width, height) {
      const w = Math.max(1, Math.ceil(width * scale));
      const h = Math.max(1, Math.ceil(height * scale));
      prepTarget.setSize(w, h);
      blurTarget.setSize(w, h);
      blur.uniforms.uTexel.value.set(1 / w, 1 / h);
      outTarget.setSize(width, height);
    },
    dispose() {
      for (const t of [prepTarget, blurTarget, outTarget]) t.dispose();
      for (const m of [prep, blur, mix]) m.dispose();
      quad.geometry.dispose();
    },
  };
}
