import type { Matrix4 } from "three";
import type { Vec3 } from "../keyframes";

/* The air itself: thin smoke that hangs round the car, and is seen only where light falls through it. Without it a
   dark section is black between one thing and the next, and the car stands in nothing. The smoke is a volume, not
   pictures of smoke: it is looked through from the lens to what stands behind it (smoke-pass.ts), so the car stands
   in it. Where no lamp reaches, it stays black. */

/** A lamp over the car, out of the picture: its light comes down through the smoke in a beam. `wide`: how far the beam
    has spread, as the sine of its half angle. */
export type Beam = { at: Vec3; to: Vec3; color: Vec3; power: number; wide: number };
export type SmokeLook = {
  /** How thick it is: 0 none. */
  amount: number;
  /** Where the air goes: aside, up, and back along the car (m/s). */
  wind: Vec3;
  beams: Beam[];
};
/** The smoke of one frame. */
export type SmokeFrame = SmokeLook & {
  /** The section's colour, which glows round the car. */
  color: Vec3;
  /** How far it has gone (m), within one PERIOD. */
  drift: Vec3;
  /** How much of the picture's left, and of its foot, it leaves the words (set/air.ts). */
  keep: readonly [number, number];
  /** A recording's screen, which stands clear of it so that its colours are its own: the way from the world to the
      screen, whose middle is 0, and half its width and height there. */
  clear?: { to: Matrix4; half: readonly [number, number] };
};

export const SMOKE = {
  /** As many as a section can have: one lamp, or two where a project sets one thing against another. */
  beams: 2,
  /** How far from the car it still hangs, and how high (m). */
  reach: 13,
  /** The picture it is found in is this many times smaller each way; and how often it is looked at along the way. */
  small: { full: 4, light: 6 },
  steps: { full: 12, light: 7 },
  /** Past this it is not looked for (m). */
  far: 26,
  /** Light fainter than the first is let go to true black, and all of it is seen from the second up. */
  toe: [0.004, 0.16],
};

/** It repeats after so many metres, and in between at a third and a ninth of that. What the car falls between two
    sections is a whole number of all three, so that the air doesn't leap where the fall ends. */
export const PERIOD = 20;

const wrap = (x: number) => ((x % PERIOD) + PERIOD) % PERIOD;

/** How far the air has gone. Added up as it goes, so that a change of wind never moves what is there. */
export function createSmokeDrift() {
  const gone: [number, number, number] = [0, 0, 0];
  const now = (fall: number, run: number): Vec3 => [wrap(gone[0]), wrap(gone[1] + fall), wrap(gone[2] - run)];
  return {
    /** `fall`: how far the car has fallen, and `run`: driven, since its section began (m). */
    step(wind: Vec3, fall: number, run: number, dt: number): Vec3 {
      gone[0] = wrap(gone[0] + wind[0] * dt);
      gone[1] = wrap(gone[1] + wind[1] * dt);
      gone[2] = wrap(gone[2] - wind[2] * dt);
      return now(fall, run);
    },
    /** Where it is `time` seconds in, for a picture that stands still. */
    put(wind: Vec3, fall: number, run: number, time: number): Vec3 {
      [gone[0], gone[1], gone[2]] = [wrap(wind[0] * time), wrap(wind[1] * time), wrap(-wind[2] * time)];
      return now(fall, run);
    },
  };
}

/** The side of the block of noise the smoke is made of. */
export const NOISE = 32;
/** The block: soft lumps in three sizes, the same every time, each side going on into the one across. */
export function billows(): Uint8Array {
  let s = 4711;
  const next = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const sum = new Float32Array(NOISE ** 3);
  for (const [cells, weight] of [[4, 0.55], [8, 0.3], [16, 0.15]] as const) {
    const grid = Float32Array.from({ length: cells ** 3 }, next);
    const g = (x: number, y: number, z: number) => grid[((z % cells) * cells + (y % cells)) * cells + (x % cells)];
    // For each step along a side: which cell it is in, and how far into it, eased.
    const step = Array.from({ length: NOISE }, (_, i) => {
      const at = (i * cells) / NOISE;
      const f = at - Math.floor(at);
      return [Math.floor(at), f * f * (3 - 2 * f)] as const;
    });
    let i = 0;
    for (const [cz, fz] of step)
      for (const [cy, fy] of step)
        for (const [cx, fx] of step) {
          const row = (y: number, z: number) => g(cx, y, z) * (1 - fx) + g(cx + 1, y, z) * fx;
          const sheet = (z: number) => row(cy, z) * (1 - fy) + row(cy + 1, z) * fy;
          sum[i++] += weight * (sheet(cz) * (1 - fz) + sheet(cz + 1) * fz);
        }
  }
  let [low, high] = [Infinity, -Infinity];
  for (const v of sum) [low, high] = [Math.min(low, v), Math.max(high, v)];
  return Uint8Array.from(sum, (v) => Math.round((255 * (v - low)) / (high - low)));
}

/** `smokeAt(uv, far)`: the light in the smoke before what stands `far` metres off there. It is found in a small picture,
    and of the four points about this one those count that saw as far as it does: else it would run over the car's edges. */
export const SMOKE_GLSL = /* glsl */ `
  #define SMOKE_FAR ${SMOKE.far.toFixed(1)}
  uniform sampler2D tSmoke;
  uniform float uSmoke;
  vec3 smokeAt(vec2 uv, float far) {
    vec2 size = vec2(textureSize(tSmoke, 0));
    vec2 at = uv * size - 0.5;
    vec2 i = floor(at);
    vec2 f = at - i;
    float mine = min(far, ${SMOKE.far.toFixed(1)});
    vec3 sum = vec3(0.0);
    float weight = 0.0;
    for (int k = 0; k < 4; k++) {
      vec2 o = vec2(float(k & 1), float(k >> 1));
      vec4 s = texelFetch(tSmoke, ivec2(clamp(i + o, vec2(0.0), size - 1.0)), 0);
      float w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * (0.002 + max(0.0, 1.0 - abs(s.a - mine) / (0.12 * mine + 0.25))) + 1e-5;
      sum += s.rgb * w;
      weight += w;
    }
    return sum / weight * uSmoke;
  }
  // Each point of the picture has one distance, and the car's edge would be a stair against the light behind it: there the
  // points round it have a say too. Needs farAt (shaders.ts).
  vec3 smokeOn(vec2 uv, vec2 texel) {
    float mine = farAt(uv);
    vec4 by = vec4(farAt(uv + texel * vec2(0.75, 0.25)), farAt(uv + texel * vec2(-0.25, 0.75)), farAt(uv + texel * vec2(-0.75, -0.25)), farAt(uv + texel * vec2(0.25, -0.75)));
    vec3 c = smokeAt(uv, mine);
    vec4 apart = abs(min(by, vec4(SMOKE_FAR)) - min(mine, SMOKE_FAR));
    if (max(max(apart.x, apart.y), max(apart.z, apart.w)) < 0.12 * min(mine, SMOKE_FAR)) return c;
    return (c * 2.0 + smokeAt(uv, by.x) + smokeAt(uv, by.y) + smokeAt(uv, by.z) + smokeAt(uv, by.w)) / 6.0;
  }`;
