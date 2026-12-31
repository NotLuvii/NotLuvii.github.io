import type { Vec3 } from "../keyframes";
import type { Studio } from "./rig";

/* The light on the car, path traced ahead of time (art/car.py): how much of what each of six sides of a room gives off
   reaches each point of the bodywork, past everything that stands in its way, and with what the rest of the car passes
   on. What the room gives off isn't in it, so it lights the car with any set's studio, and tells as well how much of a
   reflection, or of a lamp's light, is held back on its way. */

/** The sides, as the car has them: its left, its right, over it, under it, ahead of it and behind it. */
export const SIDES: Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** What a side gives a point with nothing round it, whose surface faces `c` (a cosine) towards the side: 1 is a whole
    sky of it. A cube's side seen from its middle, to within a hundredth. */
export const OPEN_SIDE = { most: 0.554, wrap: 0.8136 };
export const openSide = (c: number) => OPEN_SIDE.most * (Math.max(0, c + OPEN_SIDE.wrap) / (1 + OPEN_SIDE.wrap)) ** 2;

/** The steps the light is kept in, in the model (tools/art.mjs). */
export const LIT_STEPS = 63;
/** The same light for a part the model has none for, by the way it faces and how much sky it sees: as the model has it,
    in two lots of four, by side: left, right, over, and none; under, ahead, behind, and none. */
export function guessLight(n: Vec3, sky: number): [number[], number[]] {
  const v = SIDES.map((s) => Math.round(LIT_STEPS * Math.sqrt(openSide(dot(s, n)) * sky)));
  return [[...v.slice(0, 3), 0], [...v.slice(3), 0]];
}

/** What each side of a studio gives off, as seen from its middle: a strip fills a small part of it. */
export function sidesOf(studio: Studio): Vec3[] {
  const [sums, seen] = [SIDES.map((): number[] => [...studio.wall]), SIDES.map(() => 0)];
  // By rays, evenly over the sphere.
  const N = 4000;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963229728653;
    const d: Vec3 = [r * Math.cos(a), y, r * Math.sin(a)];
    const side = SIDES.reduce((best, s, k) => (dot(s, d) > dot(SIDES[best], d) ? k : best), 0);
    seen[side]++;
    for (const s of studio.strips) {
      const k = through(s.at, s.size, d);
      if (k > 0) for (const c of [0, 1, 2] as const) sums[side][c] += s.color[c] * k;
    }
  }
  return sums.map((s, k) => s.map((v, c) => studio.wall[c] + (v - studio.wall[c]) / seen[k]) as unknown as Vec3);
}

/** The same sides, for a car that is turned: `axes` are the car's own, in the world. */
export const turnedSides = (sides: readonly Vec3[], axes: readonly [Vec3, Vec3, Vec3]): Vec3[] =>
  SIDES.map((_, k) => {
    const d = axes[k >> 1].map((v) => (k % 2 ? -v : v));
    const from = d.map((v, a) => sides[2 * a + (v < 0 ? 1 : 0)]);
    return [0, 1, 2].map((c) => d.reduce((sum, v, a) => sum + v * v * from[a][c], 0)) as unknown as Vec3;
  });

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** How bright a strip is at a place on it, -1 to 1 each way: as a lamp behind cloth is, it falls off to its edges. */
export const cloth = (x: number, y: number) => (1 - Math.abs(x) ** 3) * (1 - Math.abs(y) ** 3);
/** How bright a strip is where a ray from the middle meets it: 0 where it doesn't. */
function through(at: Vec3, size: Vec3, d: Vec3): number {
  let [near, far] = [0, Infinity];
  for (const a of [0, 1, 2] as const) {
    const [x, y] = [(at[a] - size[a] / 2) / (d[a] || 1e-9), (at[a] + size[a] / 2) / (d[a] || 1e-9)];
    near = Math.max(near, Math.min(x, y));
    far = Math.min(far, Math.max(x, y));
  }
  if (far <= near) return 0;
  // Across its two longer sides.
  const [x, y] = [0, 1, 2].sort((a, b) => size[b] - size[a]).map((a) => Math.min(1, Math.abs((2 * (d[a] * near - at[a])) / size[a])));
  return cloth(x, y);
}
