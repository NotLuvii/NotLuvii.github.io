/* What a weightless thing does when the pointer goes by it: it is pushed along and out of the way, turns, drifts on
   after the pointer has gone, and floats back to its place. All of it as it is seen: across the picture and up it. */

type At = readonly [x: number, y: number];

export const NUDGE = {
  /** How fast a thing goes for every height of the picture the pointer moves right by it (m/s), and turns (rad/s). */
  push: 2.4,
  spin: 3.2,
  /** How near the pointer has to come, in heights of the picture. */
  reach: 0.17,
  /** The furthest it goes (m) and turns (rad, about each axis). */
  most: 0.3,
  turns: 0.55,
  /** What takes it back: a slack spring, with a little rubbing (per second; share of what would stop it dead). */
  rate: 1.7,
  drag: 0.45,
};
const STEP = 1 / 240;
/** On a wide screen there are words at the left of the picture: things go this share as far towards them. At the right
    there are some only among the skills. */
export const [TO_WORDS, TO_SKILLS] = [0.1, 0.5];

/** `at`: metres to the right and up, as seen. `turn`: radians about the picture's right, its up, and the way it is
    looked into. */
export type Nudge = { at: [right: number, up: number]; turn: [right: number, up: number, into: number] };
type Body = Nudge & { v: number[]; w: number[] };
const REST: Nudge = { at: [0, 0], turn: [0, 0, 0] };

/** Takes `push` from a speed less and less as `x` comes near `most`, so that it stops there softly. */
const less = (x: number, push: number, most: number) => (x * push > 0 ? push * Math.max(0, 1 - Math.abs(x) / most) : push);

export function createNudges() {
  const bodies = new Map<string, Body>();
  let was: At | null = null;
  return {
    /** Anything is still off its place. */
    get busy() {
      return bodies.size > 0;
    },
    of: (name: string): Nudge => bodies.get(name) ?? REST,
    /** The pointer is `at` now, 0–1 each way with up being up, or not over the picture (null). `things`: what floats, where
        in the picture it is seen (null: nowhere), and how loose it is, 0–1. */
    step(at: At | null, aspect: number, dt: number, things: readonly (readonly [name: string, at: At | null, loose: number])[]): void {
      const from = was;
      was = at;
      const [dx, dy] = at && from ? [(at[0] - from[0]) * aspect, at[1] - from[1]] : [0, 0];
      const far = Math.hypot(dx, dy);
      if (far > 0 && at && from) {
        // In short steps, so that it is the way that counts and not how often it is looked at.
        const n = Math.min(40, Math.ceil(far / (NUDGE.reach / 5)));
        for (const [name, seen, loose] of things) {
          if (!seen || loose <= 0) continue;
          for (let i = 0; i < n; i++) {
            const u = (i + 0.5) / n;
            const [ox, oy] = [(seen[0] - from[0]) * aspect - dx * u, seen[1] - from[1] - dy * u];
            const off = Math.hypot(ox, oy);
            const hit = (loose * Math.exp(-((off / NUDGE.reach) ** 2))) / n;
            if (hit * far < 1e-5) continue;
            let b = bodies.get(name);
            if (!b) bodies.set(name, (b = { at: [0, 0], turn: [0, 0, 0], v: [0, 0], w: [0, 0, 0] }));
            // Most of it along with the pointer, and some out of its way.
            const aside = (0.5 * far) / Math.max(off, 0.05);
            b.v[0] += less(b.at[0], NUDGE.push * hit * (dx + ox * aside), NUDGE.most);
            b.v[1] += less(b.at[1], NUDGE.push * hit * (dy + oy * aside), NUDGE.most);
            // Its near side goes with the pointer, and one caught off its middle is spun.
            b.w[0] += less(b.turn[0], NUDGE.spin * hit * -dy, NUDGE.turns);
            b.w[1] += less(b.turn[1], NUDGE.spin * hit * dx, NUDGE.turns);
            b.w[2] += less(b.turn[2], (NUDGE.spin * hit * (oy * dx - ox * dy)) / NUDGE.reach, NUDGE.turns);
          }
        }
      }
      for (const [name, b] of bodies) {
        for (let left = Math.min(Math.max(dt, 0), 0.25); left > 1e-9; left -= STEP) {
          const h = Math.min(STEP, left);
          for (const [x, v] of [[b.at, b.v], [b.turn, b.w]])
            for (let i = 0; i < x.length; i++) {
              v[i] += (-NUDGE.rate * NUDGE.rate * x[i] - 2 * NUDGE.drag * NUDGE.rate * v[i]) * h;
              x[i] += v[i] * h;
            }
        }
        const out = Math.hypot(...b.at);
        if (out > NUDGE.most) for (const i of [0, 1]) [b.at[i], b.v[i]] = [(b.at[i] * NUDGE.most) / out, 0.5 * b.v[i]];
        b.turn.forEach((t, i) => Math.abs(t) > NUDGE.turns && ([b.turn[i], b.w[i]] = [Math.sign(t) * NUDGE.turns, 0]));
        if ([...b.at, ...b.turn, ...b.v, ...b.w].every((x) => Math.abs(x) < 1e-3)) bodies.delete(name);
      }
    },
    /** All of it back in its place at once. */
    still() {
      bodies.clear();
      was = null;
    },
  };
}
export type Nudges = ReturnType<typeof createNudges>;
