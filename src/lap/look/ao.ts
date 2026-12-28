import { HalfFloatType, LinearFilter, Matrix4, Mesh, NoBlending, OrthographicCamera, Scene, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget, type WebGLRenderer } from "three";
import type { LazyPass } from "./post";
import { FULLSCREEN_VERT, fullScreenTriangle } from "./shaders";

/* Ambient occlusion: where the car's parts meet, and where it stands on the road, less light comes in. The car's own is
   baked into it, but as one closed car; this is found from the picture's depth, so it follows the parts as they turn,
   sink and come away. Loaded after the first frame, and not on the light tiers. */

export const AO = {
  /** How far off something still takes light away (m). */
  reach: 0.6,
  /** How much it takes, and the least that is left. */
  power: 2.8,
  least: 0.2,
  /** Below this slope what is beside a point is the surface itself. */
  bias: 0.07,
};

/** How much a thing `v` metres from a surface facing `n` hides of its sky, 0–1. The shader's formula, for the tests. */
export function hidden(v: readonly [number, number, number], n: readonly [number, number, number]): number {
  const d = Math.hypot(...v);
  const slope = (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) / Math.max(d, 1e-4);
  const near = Math.max(0, 1 - (d * d) / (AO.reach * AO.reach));
  return Math.max(0, slope - AO.bias) * near;
}

/** Where a point of the picture is, from the camera (m). */
const PLACE = /* glsl */ `
  uniform sampler2D tDepth;
  uniform mat4 uBack;
  // At the middle of a pixel of the depth, always: a point of the half size picture lies where four of them meet, and
  // which of them is read there changes from one place to the next, in bands down whatever is near the lens.
  vec3 placeAt(vec2 uv) {
    vec2 size = vec2(textureSize(tDepth, 0));
    vec2 at = clamp(floor(uv * size + 0.25), vec2(0.0), size - 1.0);
    vec4 p = uBack * vec4((at + 0.5) / size * 2.0 - 1.0, texelFetch(tDepth, ivec2(at), 0).x * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }`;

/* Half size: how much light is left at each point (red), and how far off it is (green). */
const FIND = /* glsl */ `
  #define PASS_AO
  uniform vec2 uTexel;
  uniform float uScale;
  varying vec2 vUv;
  ${PLACE}
  void main() {
    vec3 p = placeAt(vUv);
    float far = -p.z;
    if (far > 28.0) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
    // The way the surface faces: from the nearer neighbour each way, so an edge doesn't bend it.
    vec3 l = p - placeAt(vUv - vec2(uTexel.x, 0.0)), r = placeAt(vUv + vec2(uTexel.x, 0.0)) - p;
    vec3 b = p - placeAt(vUv - vec2(0.0, uTexel.y)), t = placeAt(vUv + vec2(0.0, uTexel.y)) - p;
    vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
    float reach = ${AO.reach.toFixed(2)};
    // Its reach on the picture, at most a sixth of it: near the lens it would be read from too far apart.
    float wide = min(reach * uScale / far, 0.16);
    vec2 shape = vec2(uTexel.x / uTexel.y, 1.0);
    // Sixteen turns over each four by four, which the evening-out takes together: what they differ by cancels.
    vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
    float turn = 6.2831853 / 16.0 * (4.0 * mod(cell.x + 2.0 * cell.y, 4.0) + mod(3.0 * cell.x + cell.y, 4.0));
    float taken = 0.0;
    for (int i = 0; i < 12; i++) {
      float k = (float(i) + 0.5) / 12.0;
      float a = turn + float(i) * 2.39996323;
      vec3 v = placeAt(vUv + vec2(cos(a), sin(a)) * shape * wide * k) - p;
      float d = length(v);
      taken += max(0.0, dot(v, n) / max(d, 1e-4) - ${AO.bias.toFixed(2)}) * max(0.0, 1.0 - d * d / (reach * reach));
    }
    gl_FragColor = vec4(max(0.0, 1.0 - taken / 12.0 * ${(2 * AO.power).toFixed(2)}), min(far / 28.0, 1.0), 0.0, 1.0);
  }`;

/* Half size: the noise of the turned taps, evened out over what is as far off. */
const EVEN = /* glsl */ `
  uniform sampler2D tFound;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec2 c = texture2D(tFound, vUv).rg;
    float sum = c.r;
    float weight = 1.0;
    for (int x = -2; x <= 1; x++)
      for (int y = -2; y <= 1; y++) {
        if (x == 0 && y == 0) continue;
        vec2 s = texture2D(tFound, vUv + vec2(float(x), float(y)) * uTexel).rg;
        float w = max(0.0, 1.0 - abs(s.g - c.g) * 28.0 / 0.14);
        sum += s.r * w;
        weight += w;
      }
    gl_FragColor = vec4(sum / weight, c.g, 0.0, 1.0);
  }`;

/* Full size: laid on the picture. What shines gives light, and is not in any shade. */
const LAY = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tEven;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(tColor, vUv);
    float left = mix(${AO.least.toFixed(2)}, 1.0, texture2D(tEven, vUv).r);
    float shines = smoothstep(0.7, 1.6, max(c.r, max(c.g, c.b)));
    gl_FragColor = vec4(c.rgb * mix(left, 1.0, shines), c.a);
  }`;

export function createAo(renderer: WebGLRenderer): LazyPass {
  const half = () => new WebGLRenderTarget(1, 1, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const [found, even] = [half(), half()];
  const out = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const make = (name: string, fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
    new ShaderMaterial({ name: `look:${name}`, uniforms, vertexShader: FULLSCREEN_VERT, fragmentShader, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false });
  const texel = { value: new Vector2(1, 1) };
  const find = make("ao", FIND, { tDepth: { value: null }, uBack: { value: new Matrix4() }, uTexel: texel, uScale: { value: 1 } });
  const smooth = make("ao-even", EVEN, { tFound: { value: found.texture }, uTexel: texel });
  const lay = make("ao-lay", LAY, { tColor: { value: null }, tEven: { value: even.texture } });
  const quad = new Mesh(fullScreenTriangle(), find);
  quad.frustumCulled = false;
  const scene = new Scene().add(quad);
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const draw = (m: ShaderMaterial, t: WebGLRenderTarget) => {
    quad.material = m;
    renderer.setRenderTarget(t);
    renderer.render(scene, flat);
  };
  return {
    name: "ao",
    materials: [find, smooth, lay],
    render({ camera, color, depth }) {
      const u = find.uniforms;
      u.tDepth.value = depth;
      u.uBack.value.copy(camera.projectionMatrixInverse);
      u.uScale.value = camera.projectionMatrix.elements[5] * 0.5;
      lay.uniforms.tColor.value = color;
      draw(find, found);
      draw(smooth, even);
      draw(lay, out);
      return out.texture;
    },
    resize(width, height) {
      const [w, h] = [Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2))];
      found.setSize(w, h);
      even.setSize(w, h);
      out.setSize(width, height);
      texel.value.set(1 / w, 1 / h);
    },
    dispose() {
      for (const t of [found, even, out]) t.dispose();
      for (const m of [find, smooth, lay]) m.dispose();
      quad.geometry.dispose();
    },
  };
}
