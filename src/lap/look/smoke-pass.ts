import { Data3DTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, RedFormat, RepeatWrapping, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type WebGLRenderer } from "three";
import { PUFFS, SCATTER } from "../set/scatter";
import type { LazyPass } from "./post";
import { FULLSCREEN_VERT, fullScreenTriangle } from "./shaders";
import { billows, NOISE, PERIOD, SMOKE } from "./smoke";

/* The smoke, looked through from the lens to what the picture shows there, a few steps at a time, in a small picture of
   its own that the composite lays over the scene. Loaded after the first frame. */

const n1 = (v: number) => v.toFixed(3);

const FIND = (light: boolean) => /* glsl */ `
  #define STEPS ${light ? SMOKE.steps.light : SMOKE.steps.full}
  uniform sampler2D tDepth;
  uniform sampler3D tBillows;
  uniform mat4 uBack;
  uniform mat4 uOut;
  uniform vec3 uDrift, uColor;
  uniform float uAmount;
  uniform vec2 uKeep;
  uniform mat4 uClear;
  uniform vec2 uClearHalf;
  uniform vec4 uBeamAt[${SMOKE.beams}];
  uniform vec4 uBeamWay[${SMOKE.beams}];
  uniform vec3 uBeamColor[${SMOKE.beams}];
  uniform vec4 uPuffs[${PUFFS}];
  uniform vec2 uPuffWay[${PUFFS}];
  uniform float uShape;
  uniform vec2 uBlast;
  varying vec2 vUv;

  float thick(vec3 p) {
    vec3 q = p - uDrift;
    // The large lumps lean the small ones about, or it would be a grid of them.
    float big = textureLod(tBillows, q / ${n1(PERIOD)}, 0.0).r;
    float mid = textureLod(tBillows, q * ${n1(3 / PERIOD)} + big * 0.35, 0.0).r;
    float lumps = big * 0.4 + mid * 0.6;
    ${light ? "" : `lumps += (textureLod(tBillows, q * ${n1(9 / PERIOD)} + mid * 0.3, 0.0).r - 0.5) * 0.22;`}
    // Never quite clear between the lumps, so that a beam is whole from its lamp to the car.
    float d = smoothstep(0.34, 0.8, lumps);
    d = 0.16 + 1.25 * d * d;
    float r = length(p * vec3(1.0, 1.25, 1.0));
    return d * (1.0 - smoothstep(${n1(SMOKE.reach * 0.45)}, ${n1(SMOKE.reach)}, r));
  }

  vec3 lightAt(vec3 p) {
    // A little everywhere round the car, in the section's colour, and the lamps' beams.
    vec3 c = uColor * 0.012 * exp(-dot(p, p) * 0.04);
    for (int i = 0; i < ${SMOKE.beams}; i++) {
      vec3 v = p - uBeamAt[i].xyz;
      float along = dot(v, uBeamWay[i].xyz);
      if (along <= 0.0) continue;
      float d2 = dot(v, v);
      // How far from the middle of the beam, against how wide it is there.
      float out_ = (d2 - along * along) / (along * along * uBeamWay[i].w * uBeamWay[i].w);
      c += uBeamColor[i] * uBeamAt[i].w * (0.7 * exp(-out_ * 1.1) + 1.3 * exp(-out_ * 5.0)) * 2.4 / (1.0 + 0.05 * d2) * (1.0 - smoothstep(7.5, 12.5, along));
    }
    return c;
  }

  void main() {
    vec2 size = vec2(textureSize(tDepth, 0));
    float depth = texelFetch(tDepth, ivec2(clamp(floor(vUv * size), vec2(0.0), size - 1.0)), 0).x;
    vec4 b = uBack * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec3 to = b.xyz / b.w;
    float far = min(-to.z, ${n1(SMOKE.far)});
    vec3 ray = to / -to.z;
    // A screen that is read has none before it.
    vec4 on = uClear * (uOut * vec4(to, 1.0));
    if (abs(on.z) < 0.05 && abs(on.x) < uClearHalf.x && abs(on.y) < uClearHalf.y) { gl_FragColor = vec4(0.0, 0.0, 0.0, far); return; }
    // The pointer's air pushes it aside, and thins it where it went.
    vec2 push = vec2(0.0);
    float gone = 0.0;
    for (int i = 0; i < ${PUFFS}; i++) {
      vec4 puff = uPuffs[i];
      if (puff.z <= 0.0) continue;
      vec2 off = (vUv * 2.0 - 1.0 - puff.xy) * vec2(uShape, 1.0) * 0.5;
      float wide = puff.w * 1.25;
      float hit = puff.z * exp(-dot(off, off) / (wide * wide));
      push += hit * (off * 1.6 + uPuffWay[i] * 0.12);
      gone += hit;
    }
    // Between the steps of one point fall those of its neighbours, which the evening-out takes together.
    vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
    float first = (4.0 * mod(cell.x + 2.0 * cell.y, 4.0) + mod(3.0 * cell.x + cell.y, 4.0) + 0.5) / 16.0;
    vec3 sum = vec3(0.0);
    // Most of it hangs behind the car, or it would lie on its paint like dust.
    float car = length(uOut[3].xyz);
    float from = max(0.6, car - 3.0);
    // Past the car's light there is nothing to find: the steps go where the beam is.
    float step_ = max(min(far, car + 7.5) - from, 0.0) / float(STEPS);
    for (int i = 0; i < STEPS; i++) {
      float s = from + (float(i) + first) * step_;
      vec3 v = ray * s;
      vec3 p = (uOut * vec4(v - vec3(push, 0.0) * s, 1.0)).xyz;
      // The ring of air that goes out as the car is launched has the smoke before it.
      float r = max(length(p.xz), 0.3);
      if (uBlast.y > 0.0) p.xz -= p.xz / r * uBlast.y * 2.2 * smoothstep(0.0, 2.5, uBlast.x - r);
      float d = thick(p) * mix(0.12, 1.0, smoothstep(car - 1.6, car + 1.8, s)) * smoothstep(from, from + 1.2, s);
      if (d > 0.003) sum += d * lightAt(p);
    }
    float keep = (1.0 - uKeep.x * (1.0 - smoothstep(0.24, 0.5, vUv.x))) * (1.0 - uKeep.y * (1.0 - smoothstep(0.28, 0.54, vUv.y)));
    // Over the strip along the foot of the page there is none to end at its edge.
    keep *= smoothstep(0.03, 0.3, vUv.y);
    // As much of it as the way through it is long: how many steps that took makes no difference.
    gl_FragColor = vec4(sum * step_ * length(ray) * uAmount * keep / (1.0 + 1.6 * gone), far);
  }`;

/* The steps' noise, evened out over what is as far off. */
const EVEN = /* glsl */ `
  #define TOE_FROM ${SMOKE.toe[0]}
  #define TOE_TO ${SMOKE.toe[1]}
  uniform sampler2D tFound;
  varying vec2 vUv;
  void main() {
    ivec2 size = textureSize(tFound, 0);
    ivec2 at = ivec2(gl_FragCoord.xy);
    vec4 c = texelFetch(tFound, at, 0);
    vec3 sum = vec3(0.0);
    float weight = 0.0;
    for (int x = -2; x <= 1; x++)
      for (int y = -2; y <= 1; y++) {
        vec4 s = texelFetch(tFound, clamp(at + ivec2(x, y), ivec2(0), size - 1), 0);
        float w = max(0.0, 1.0 - abs(s.a - c.a) / (0.12 * c.a + 0.25)) + 1e-4;
        sum += s.rgb * w;
        weight += w;
      }
    vec3 lit = sum / weight;
    // The faintest of it goes to true black: the room is black, and only what a lamp falls on is seen.
    float most = max(lit.r, max(lit.g, lit.b));
    // And where the lumps gather it never gets so bright that it takes over from the car.
    gl_FragColor = vec4(lit * smoothstep(TOE_FROM, TOE_TO, most) / (1.0 + 0.9 * most), c.a);
  }`;

export function createSmoke(renderer: WebGLRenderer, light: boolean): LazyPass {
  const target = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  const [found, even] = [target(), target()];
  const lumps = new Data3DTexture(billows(), NOISE, NOISE, NOISE);
  lumps.format = RedFormat;
  lumps.minFilter = lumps.magFilter = LinearFilter;
  lumps.wrapS = lumps.wrapT = lumps.wrapR = RepeatWrapping;
  lumps.unpackAlignment = 1;
  lumps.needsUpdate = true;
  const make = (name: string, fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
    new ShaderMaterial({ name: `look:${name}`, uniforms, vertexShader: FULLSCREEN_VERT, fragmentShader, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false });
  const each = <T>(f: () => T) => Array.from({ length: SMOKE.beams }, f);
  const at = each(() => new Vector4());
  const way = each(() => new Vector4());
  const color = each(() => new Vector3());
  const find = make("smoke", FIND(light), {
    tDepth: { value: null }, tBillows: { value: lumps }, uBack: { value: new Matrix4() }, uOut: { value: new Matrix4() }, uDrift: { value: new Vector3() }, uColor: { value: new Vector3() },
    uAmount: { value: 0 }, uKeep: { value: new Vector2() }, uClear: { value: new Matrix4() }, uClearHalf: { value: new Vector2() }, uBeamAt: { value: at }, uBeamWay: { value: way }, uBeamColor: { value: color }, ...SCATTER,
  });
  const smooth = make("smoke-even", EVEN, { tFound: { value: found.texture } });
  const quad = new Mesh(fullScreenTriangle(), find);
  quad.frustumCulled = false;
  const scene = new Scene().add(quad);
  const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const draw = (m: ShaderMaterial, t: WebGLRenderTarget) => {
    quad.material = m;
    renderer.setRenderTarget(t);
    renderer.render(scene, flat);
  };
  const aim = new Vector3();
  return {
    name: "smoke",
    materials: [find, smooth],
    render({ camera, depth, frame }) {
      const f = frame.smoke;
      if (!f) return even.texture;
      const u = find.uniforms;
      u.tDepth.value = depth;
      u.uBack.value.copy(camera.projectionMatrixInverse);
      u.uOut.value.copy(camera.matrixWorld);
      u.uDrift.value.set(...f.drift);
      u.uColor.value.set(...f.color);
      u.uAmount.value = f.amount;
      u.uKeep.value.set(...f.keep);
      if (f.clear) u.uClear.value.copy(f.clear.to);
      u.uClearHalf.value.set(...(f.clear?.half ?? [0, 0]));
      for (const [i, b] of f.beams.entries()) {
        at[i].set(...b.at, b.power);
        aim.set(b.to[0] - b.at[0], b.to[1] - b.at[1], b.to[2] - b.at[2]).normalize();
        way[i].set(aim.x, aim.y, aim.z, b.wide);
        color[i].set(...b.color);
      }
      draw(find, found);
      draw(smooth, even);
      return even.texture;
    },
    resize(width, height) {
      const by = light ? SMOKE.small.light : SMOKE.small.full;
      for (const t of [found, even]) t.setSize(Math.max(1, Math.ceil(width / by)), Math.max(1, Math.ceil(height / by)));
    },
    dispose() {
      for (const t of [found, even]) t.dispose();
      for (const m of [find, smooth]) m.dispose();
      lumps.dispose();
      quad.geometry.dispose();
    },
  };
}
