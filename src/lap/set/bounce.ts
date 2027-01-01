import type { Vec3 } from "../keyframes";
import type { Hang } from "./hover";

/* The car caught in the air at the end of a fall, or of its leap, as by a trampoline: it goes on down past its place,
   comes back up over it, and down again, less each time, its nose and its sides tipping late after it. The fall follows the
   scroll; this goes in its own time from the moment the car is caught, wherever the scroll goes then. */

/** Where the lap is from the place where a car is caught: the chapter line it fell over, how many screens past that place,
    and how hard it is caught there (1: from a whole fall). */
export type Catch = { line?: number; x: number; size: number };
/** How far it is from its place: up (metres), and its nose and side (radians). `v`: how fast it goes up, in metres a second. */
export type Sway = { y: number; v: number; nose: number; roll: number; busy: boolean };

/** Each on a spring of its own: how fast it swings, how much of each swing is lost, and how fast it is sent off. */
const SPRINGS = [
  { rate: 5.2, drag: 0.28, kick: -1.05 },
  { rate: 4.3, drag: 0.28, kick: 0.13 },
  { rate: 3.4, drag: 0.28, kick: -0.08 },
];
/** The furthest the lap may move in one frame and still have fallen there, in screens: more is a jump. */
const NEAR = 0.7;
const STEP = 1 / 240;
const STILL: Sway = { y: 0, v: 0, nose: 0, roll: 0, busy: false };

export function createBounce() {
  const at = [0, 0, 0];
  const v = [0, 0, 0];
  let was: Catch = { x: NaN, size: 0 };
  const rest = () => {
    at.fill(0);
    v.fill(0);
    return STILL;
  };
  return {
    /** `dt` seconds on. `cut`: the lap was put where it is at once, so nothing fell. */
    step(now: Catch, dt: number, cut = false): Sway {
      const caught = now.line !== undefined && now.line === was.line && was.x < 0 && now.x >= 0 && now.x - was.x < NEAR;
      was = { ...now };
      if (cut) return rest();
      if (caught) SPRINGS.forEach((s, i) => (v[i] += s.kick * now.size));
      for (let left = Math.min(Math.max(dt, 0), 0.25); left > 1e-9; left -= STEP) {
        const h = Math.min(STEP, left);
        SPRINGS.forEach((s, i) => {
          v[i] -= (s.rate * s.rate * at[i] + 2 * s.drag * s.rate * v[i]) * h;
          at[i] += v[i] * h;
        });
      }
      if (at.every((a) => Math.abs(a) < 5e-4) && v.every((a) => Math.abs(a) < 3e-3)) return rest();
      return { y: at[0], v: v[0], nose: at[1], roll: at[2], busy: true };
    },
    /** With time held still, or put somewhere at once: it hangs where it hangs. */
    still(): Sway {
      was = { x: NaN, size: 0 };
      return rest();
    },
  };
}

/** How the car hangs as it bounces, with room for `share` (0–1) of it. */
export function bounced(h: Hang, s: Sway, share: number): Hang {
  if (h.free <= 0 || !s.busy) return h;
  const add = (to: Vec3, by: Vec3) => to.map((x, i) => x + by[i] * share) as unknown as Vec3;
  return { ...h, shift: add(h.shift, [0, s.y, 0]), turn: add(h.turn, [s.nose, 0, s.roll]) };
}
