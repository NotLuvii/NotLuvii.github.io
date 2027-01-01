import { type Matrix4, type PerspectiveCamera, Vector2, Vector3, Vector4 } from "three";
import type { Vec3 } from "../keyframes";
import { trail } from "../set/wake";

/* Heat haze: the air shimmers behind the exhausts, and over the brakes while they glow. Each plume is a widening line in
   the world; the composite bends the picture inside it, but only what stands behind it. */

export type Plume = { from: Vec3; to: Vec3; /** How wide it is at each end (m). */ wide: [number, number]; /** 0–1. */ power: number };
export const PLUMES = 4;

/** Where the hot air comes out, on the car: its left, up and ahead. */
const EXHAUST: Vec3 = [0.25, 0.6, -1.05];
const BRAKE: Vec3 = [0.68, 0.4, 1.62];

/** The plumes of a car standing `at`, turned by `turn`. `wind`: where the air takes them, in the car's own directions
    (set/wake.ts). `engine`: how hot the exhaust is, 0–1; `brakes` the same. */
export function plumesOf({ at, turn, wind, engine, brakes }: { at: Vec3; turn: number; wind: Vec3; engine: number; brakes: number }): Plume[] {
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  const place = ([x, y, z]: Vec3): Vec3 => [at[0] + x * c + z * s, at[1] + y, at[2] - x * s + z * c];
  const plume = ([x, y, z]: Vec3, side: number, long: number, rise: number, wide: [number, number], power: number): Plume => {
    const [dx, dy, dz] = trail(wind, long);
    return { from: place([x * side, y, z]), to: place([x * side + dx, y + dy + rise, z + dz]), wide, power };
  };
  const hot = brakes * engine;
  return [
    plume(EXHAUST, 1, 4.2, 0.95, [0.17, 1.05], engine),
    plume(EXHAUST, -1, 4.2, 0.95, [0.17, 1.05], engine),
    plume(BRAKE, 1, 0.6, 1.15, [0.26, 0.5], hot),
    plume(BRAKE, -1, 0.6, 1.15, [0.26, 0.5], hot),
  ];
}

/** A plume as the picture shows it: each end's place (0–1 each way), its width in picture heights, and its distance. */
export type Seen = { from: Vector4; to: Vector4; power: number };
const NEAREST = 0.35;
const v = new Vector3();
export function hazeOn(plumes: readonly Plume[], camera: PerspectiveCamera): Seen[] {
  const scale = camera.projectionMatrix.elements[5] * 0.5;
  const end = (at: Vec3, wide: number): Vector4 => {
    const far = -v.set(...at).applyMatrix4(camera.matrixWorldInverse).z;
    v.applyMatrix4(camera.projectionMatrix);
    return new Vector4(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, (wide * scale) / Math.max(far, NEAREST), far);
  };
  return plumes.map(({ from, to, wide, power }) => {
    const [a, b] = [end(from, wide[0]), end(to, wide[1])];
    // Behind the lens, or right before it, a line can't be laid on the picture: it is gone before it gets there.
    const near = Math.min(a.w, b.w);
    return { from: a, to: b, power: power * Math.min(1, Math.max(0, (near - NEAREST) / 0.6)) };
  });
}

/** A recording that is read: where it hangs, and half its width and height. The hot air bends none of it. */
export type Recording = { at: Matrix4; half: readonly [number, number] };
/** Its corners as the picture shows them (0–1 each way), the same way round from whichever side it is seen; none where
    a part of it is behind the lens. */
export function cornersOn({ at, half: [w, h] }: Recording, camera: PerspectiveCamera): Vector2[] | undefined {
  const all: Vector2[] = [];
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    v.set(x * w, y * h, 0).applyMatrix4(at).applyMatrix4(camera.matrixWorldInverse);
    if (v.z > -camera.near) return undefined;
    v.applyMatrix4(camera.projectionMatrix);
    all.push(new Vector2(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5));
  }
  const [a, b, c] = all;
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0 ? all.reverse() : all;
}
/** Whether a place in the picture is on it; the shader below asks the same. */
export const insideOf = (corners: readonly Vector2[], x: number, y: number): boolean =>
  corners.every((a, i) => { const b = corners[(i + 1) % 4]; return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0; });

/** How far it bends the picture, against its own width; how fast its eddies go (widths a second); and the little light
    of its own that is caught in them, which is all there is to see of it before the dark. */
export const HAZE = { bend: 0.3, speed: 2.6, glow: 0.09 };

/** `hazeAt(uv, seen)`: how far what is seen at `uv` is moved, and how much the hot air there shows. Needs `hash12` and `farAt` (shaders.ts). */
export const HAZE_GLSL = /* glsl */ `
  uniform vec4 uHazeFrom[${PLUMES}];
  uniform vec4 uHazeTo[${PLUMES}];
  uniform float uHaze[${PLUMES}];
  uniform vec2 uRead[4];
  uniform float uReads;
  bool isRead(vec2 uv) {
    if (uReads < 0.5) return false;
    for (int i = 0; i < 4; i++) {
      vec2 a = uRead[i];
      vec2 ab = uRead[(i + 1) % 4] - a;
      if (ab.x * (uv.y - a.y) - ab.y * (uv.x - a.x) < 0.0) return false;
    }
    return true;
  }
  float eddy(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + 1.0), f.x), f.y) - 0.5;
  }
  vec3 hazeAt(vec2 uv, float aspect, float time) {
    vec2 shape = vec2(aspect, 1.0);
    vec2 bend = vec2(0.0);
    float shows = 0.0;
    // Nor does it glow over a recording.
    if (isRead(uv)) return vec3(0.0);
    for (int i = 0; i < ${PLUMES}; i++) {
      if (uHaze[i] <= 0.001) continue;
      vec2 a = uHazeFrom[i].xy * shape;
      vec2 ab = uHazeTo[i].xy * shape - a;
      vec2 p = uv * shape - a;
      float k = clamp(dot(p, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      float wide = mix(uHazeFrom[i].z, uHazeTo[i].z, k);
      float d = length(p - ab * k) / wide;
      if (d > 2.0) continue;
      float hot = uHaze[i] * exp(-d * d * 1.8) * (1.0 - 0.8 * k);
      // It has its own distance: what stands before it is not bent, what is close behind it hardly, and the
      // distance most.
      float behind = farAt(uv) - mix(uHazeFrom[i].w, uHazeTo[i].w, k);
      hot *= smoothstep(-0.15, 0.25, behind);
      float moves = 0.07 + 0.93 * smoothstep(0.8, 5.0, behind);
      vec2 along = ab / max(length(ab), 1e-4);
      vec2 q = vec2(dot(p, along), dot(p, vec2(-along.y, along.x))) / uHazeFrom[i].z;
      q.x -= time * ${HAZE.speed.toFixed(1)};
      q += float(i) * 17.0;
      vec2 e = vec2(eddy(q * 1.5), eddy(q * 1.5 + 31.7)) + 0.5 * vec2(eddy(q * 3.4 + 7.1), eddy(q * 3.4 + 53.3));
      // Only by the outlet, and soft: the dark further out stays black.
      shows += hot * hot * exp(-9.0 * k) * max(0.0, 0.6 + e.x);
      bend += e * moves * hot * uHazeFrom[i].z * ${HAZE.bend.toFixed(2)};
    }
    bend /= shape;
    // What is nearer is not drawn out into the distance beside it: nor its edge, which is blended with that distance
    // for a pixel or two round it.
    if (dot(bend, bend) > 0.0) {
      vec2 to = uv + bend;
      vec2 px = 2.0 / uResolution;
      float near = min(min(farAt(to + px), farAt(to - px)), min(farAt(to + vec2(px.x, -px.y)), farAt(to + vec2(-px.x, px.y))));
      if (min(near, farAt(to)) < farAt(uv) - 0.5 || isRead(to)) bend = vec2(0.0);
    }
    return vec3(bend, shows);
  }`;
