import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector2, ZeroFactor } from "three";
import type { Vec3 } from "../keyframes";
import { AIR, KEEP, VEIL } from "./air";
import { SCATTER, SCATTERS } from "./scatter";

/* The racing line: one bold line through the whole lap, from the grid to the flag, that the car is always on. At the grid
   and the finish it lies on the road, and comes round out of the dark to the car and on ahead of it. Where the car falls
   it goes down with it, and trails above it. From the drop to the finish, where there is no road, it winds through the
   air round the car, and gives way to the pointer; as the car comes down it comes down after it. It is drawn as the car stands: what moves along it is its light. */

/** How far it goes behind the car, and ahead of it, in metres. */
export const [BACK, ON] = [30, 24];
/** Half as wide as it is, in metres, and how far off the road its middle lies. */
export const [WIDE, HIGH] = [0.062, 0.05];

export type Bends = [behind: number, ahead: number];

/** Where the line is, and what the car does on it. */
export type Course = {
  /** How far round it comes, in metres aside at its far ends: behind the car, and ahead of it. */
  bends: Bends;
  /** How far the car has fallen from the road it was on, in metres; Infinity once that is out of sight. */
  fallen: number;
  /** How far what is behind the car stands up from it, 0 (along the road) to 1 (straight up), once it is off that road. */
  up: number;
  /** How far the car floats, 0–1. */
  free: number;
  /** How far the car is over its place as it bounces, in metres (less than 0: under it). The line gives with it. */
  dip?: number;
  time: number;
};

/** The lesser of the two, rounded off where they meet. */
function lesser(a: number, b: number): number {
  if (b === Infinity) return a;
  const round = 2.2 * Math.min(1, b);
  return 0.5 * (a - Math.sqrt((a - b) ** 2 + round) + Math.sqrt(b * b + round));
}

/** Where it is `s` metres along: less than 0 behind the car, more ahead of it. */
export function lineAt(s: number, o: Course): Vec3 {
  const far = Math.abs(s);
  // Straight under the car, then round: no road is straight for long.
  const aside = (bend: number, long: number) => bend * Math.min(1, Math.max(0, (far - 2) / (long - 2))) ** 1.7;
  let road: Vec3;
  if (s >= 0) road = [aside(o.bends[1], ON), HIGH, s];
  else {
    const rises = lesser(far, Math.max(0, o.fallen));
    const turn = (Math.PI / 2) * (o.fallen === Infinity ? o.up : 1);
    // As it comes down it lies straight behind the car first, and then finds its way round again.
    const lies = o.fallen === Infinity ? 1 - Math.min(1, Math.max(0, o.up)) : 1 - rises / far;
    road = [aside(o.bends[0], BACK) * lies, Math.max(HIGH, HIGH + rises * Math.sin(turn)), -(far - rises) - rises * Math.cos(turn)];
  }
  if (o.free <= 0) return road;
  // In the air: a wide, slow wave that dips under the car, rises behind it and leaves past its nose.
  const slow = o.time * 0.22;
  const air: Vec3 = [
    1.9 * Math.sin(s * 0.27 + 0.3) * (1 - Math.exp(-(far * far) / 9)) + 0.2 * Math.sin(s * 0.4 + slow),
    -0.45 + (s < 0 ? 0.017 : 0.01) * (far * far) / (1 + 0.03 * far) + 0.1 * Math.sin(s * 0.4 - slow * 1.3) + (o.dip ?? 0) * Math.exp(-(far * far) / 12),
    s,
  ];
  return road.map((v, a) => v + (air[a] - v) * o.free) as unknown as Vec3;
}

export type RacingLine = {
  mesh: Mesh;
  /** `power`: how bright it is; `solid`: 1 where the set is white, and it is paint, not light. `gone`: how far the car has
      driven off along it. `ahead`: how much there is of it ahead of the car. `keep`: how much of the picture's left, and
      of its foot, it leaves to the words, 0–1. */
  set(o: Course & { color: Vec3; power: number; solid: number; run: number; gone: number; ahead: number; lift: number; keep: [left: number, foot: number] }): void;
};

/** `light`: whether it is for a light tier (tier.ts). */
export function buildRacingLine(light = false): RacingLine {
  const POINTS = light ? 110 : 280;
  const at = new Float32Array(POINTS * 6);
  const on = new Float32Array(POINTS * 6);
  const way = new Float32Array(POINTS * 4);
  const index: number[] = [];
  // Closer together by the car, where it is seen from near.
  const place = Array.from({ length: POINTS }, (_, i) => {
    const u = (2 * i) / (POINTS - 1) - 1;
    return u < 0 ? -BACK * Math.abs(u) ** 1.5 : ON * u ** 1.5;
  });
  for (let i = 0; i < POINTS; i++) {
    way.set([place[i], -1, place[i], 1], i * 4);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  }
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(at, 3).setUsage(DynamicDrawUsage);
  const onward = new BufferAttribute(on, 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("onward", onward);
  geometry.setAttribute("way", new BufferAttribute(way, 2));
  geometry.setIndex(index);
  const material = new ShaderMaterial({
    name: "set:racing-line",
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    // Its colour is added; what it covers is told apart, so that it can be light on black and paint on white.
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms: { ...AIR, ...SCATTER, uFree: { value: 0 }, uColor: { value: new Color() }, uPower: { value: 1 }, uSolid: { value: 0 }, uTime: { value: 0 }, uRun: { value: 0 }, uGone: { value: 0 }, uAhead: { value: 1 }, uKeep: { value: new Vector2() } },
    vertexShader: /* glsl */ `
      attribute vec3 onward;
      attribute vec2 way;
      varying float vAcross, vAlong, vFar, vGlow;
      varying vec4 vAt;
      uniform float uFree;
      ${SCATTERS}
      void main() {
        vec3 along = onward;
        vec3 eye = cameraPosition - position;
        vFar = length(eye);
        // A core, and a glow round it as wide again. Never thinner than a line can be seen.
        float wide = max(${WIDE.toFixed(3)}, vFar * 0.0022);
        // In the air it turns towards the eye and away again: seen along itself it is narrow, or it would fold over there.
        float side = length(cross(normalize(along), eye / vFar));
        wide *= mix(1.0, mix(0.22, 1.0, smoothstep(0.04, 0.5, side)), uFree);
        vGlow = 2.6;
        vec3 p = position + normalize(cross(along, eye) + vec3(1e-6, 0.0, 0.0)) * way.y * wide * vGlow;
        vAcross = way.y * vGlow;
        vAlong = way.x;
        vAt = projectionMatrix * viewMatrix * vec4(p, 1.0);
        // Both its edges alike (or it would be pinched), as far as its middle is pushed.
        if (uFree > 0.0) {
          vec4 middle = projectionMatrix * viewMatrix * vec4(position, 1.0);
          vec4 pushed = scattered(middle, 0.5);
          if (middle.w > 0.0) vAt.xy += (pushed.xy - middle.xy) / middle.w * vAt.w * uFree;
        }
        gl_Position = vAt;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uPower, uSolid, uTime, uRun, uGone, uAhead;
      varying float vAcross, vAlong, vFar, vGlow;
      varying vec4 vAt;
      ${VEIL}
      ${KEEP}
      void main() {
        float a = abs(vAcross);
        float soft = max(fwidth(vAcross), 0.02);
        float core = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, a);
        float glow = exp(-a * 1.5) * (1.0 - smoothstep(0.7 * vGlow, vGlow, a)) * (1.0 - uSolid);
        // Light runs along it to the car and on, faster as the car drives.
        float s = vAlong - uRun - uTime * 5.0;
        float x = fract(s / 9.0);
        float runs = pow(x, 4.0) * smoothstep(1.0, 0.96, x);
        float driven = 1.0 - smoothstep(-0.5, 0.5, vAlong - uGone);
        float there = mix(uAhead * 0.62, 1.0, driven);
        // It comes out of the dark, and goes back into it, at its two ends.
        float ends = smoothstep(${(-BACK).toFixed(1)}, ${(-BACK * 0.55).toFixed(2)}, vAlong) * (1.0 - smoothstep(${(ON * 0.5).toFixed(2)}, ${ON.toFixed(1)}, vAlong));
        float near = smoothstep(0.5, 2.4, vFar);
        float all = there * ends * keep(vAt) * near * (1.0 - veil(vFar)) * uPower;
        vec3 light = uColor * (core * (0.85 + 1.5 * runs) + glow * (0.3 + 0.7 * runs)) + vec3(dot(uColor, vec3(0.5))) * core * (0.12 + 1.3 * runs) * (1.0 - uSolid);
        vec3 paint = uColor * core;
        gl_FragColor = vec4(mix(light, paint, uSolid) * all, clamp(core * all, 0.0, 1.0) * uSolid);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "racing-line";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const u = material.uniforms;
  /** The course it was last laid on: on a road that stays as it is there is nothing to lay again. */
  let laid = "";
  return {
    mesh,
    set(o) {
      mesh.visible = o.power > 0.001;
      if (!mesh.visible) return;
      u.uColor.value.setRGB(...o.color);
      u.uPower.value = o.power;
      u.uSolid.value = o.solid;
      u.uTime.value = o.time;
      u.uFree.value = o.free;
      u.uRun.value = o.run;
      u.uGone.value = o.gone;
      u.uAhead.value = o.ahead;
      u.uKeep.value.set(...o.keep);
      const course = `${o.bends} ${o.fallen} ${o.up} ${o.free} ${o.dip ?? 0} ${o.free > 0 ? o.time : 0}`;
      if (course === laid) return;
      laid = course;
      const all = place.map((s) => lineAt(s, o));
      all.forEach((p, i) => {
        const [a, b] = [all[Math.max(0, i - 1)], all[Math.min(POINTS - 1, i + 1)]];
        for (const k of [0, 3]) {
          at.set(p, i * 6 + k);
          on.set([b[0] - a[0], b[1] - a[1], b[2] - a[2]], i * 6 + k);
        }
      });
      position.needsUpdate = onward.needsUpdate = true;
    },
  };
}
