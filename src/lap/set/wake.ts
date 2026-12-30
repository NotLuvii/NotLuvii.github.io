import type { Vec3 } from "../keyframes";

/* What the air does round the car, which is what the lines of light on it go by: back along it as it stands or
   drives, up past it as it falls, down as it leaps, aside as it steers. What trails has a weight of its own: it follows
   late, goes a little too far, and settles. In the car's own directions: towards its left, up, and back. */

export type Motion = {
  /** Whether it falls, and how fast it falls or drives, 0–1 (look/passage.ts). */
  falls: boolean;
  flood: number;
  /** How fast it rises in a leap (1) or comes down from it (-1), or bounces. */
  climb: number;
  /** How far its front wheels are turned, in radians. */
  steer: number;
  /** Its own speed as it is sent off at the finish, km/h. */
  speed: number;
};

/** Where the air goes, and how strongly: 1 is the draught it stands in. */
export function windFor(m: Motion): Vec3 {
  const side = -1.3 * m.steer;
  if (m.falls) return [side, m.flood - 0.62 * m.climb, 1 - 0.9 * m.flood];
  return [side, -0.62 * m.climb || 0, 1 + 0.75 * m.flood + 0.9 * Math.min(1, m.speed / 160)];
}

/** Within how far of the car what is loose has turned into the wind, in metres. */
export const TURNS = 0.45;

/** Where a point `d` metres along something loose is, from where it leaves the car. flow.ts does the same on the GPU. */
export function trail(wind: Vec3, d: number): Vec3 {
  const long = Math.hypot(...wind) || 1;
  const k = d / (d + TURNS);
  const [x, y, z] = wind.map((v) => v / long);
  return [x * k * d || 0, y * k * d || 0, -(1 - k + z * k) * d];
}

/** A soft spring after the wind: how fast it swings, and how much of each swing is lost. */
const [RATE, DRAG] = [9, 0.42];
const STEP = 1 / 240;

export function createWake() {
  let at: Vec3 = [0, 0, 1];
  let v: Vec3 = [0, 0, 0];
  return {
    get wind(): Vec3 {
      return at;
    },
    /** It is there at once (a jump, or time held still). */
    put(to: Vec3): Vec3 {
      v = [0, 0, 0];
      return (at = to);
    },
    step(to: Vec3, dt: number): Vec3 {
      const [p, q] = [[...at], [...v]] as [number[], number[]];
      for (let left = Math.min(Math.max(dt, 0), 0.25); left > 1e-9; left -= STEP) {
        const h = Math.min(STEP, left);
        for (let a = 0; a < 3; a++) {
          q[a] += (RATE * RATE * (to[a] - p[a]) - 2 * DRAG * RATE * q[a]) * h;
          p[a] += q[a] * h;
        }
      }
      v = q as unknown as Vec3;
      return (at = p as unknown as Vec3);
    },
  };
}
