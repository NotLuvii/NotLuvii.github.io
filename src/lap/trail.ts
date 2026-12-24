import { rng } from "./random";

/* The light the pointer leaves behind it, as a car's lamp does on a long exposure: a line that tapers off where it
   has been; and the sparks a click strikes. Only the numbers, in CSS pixels and milliseconds: cursor.ts draws them. */

export const TRAIL = {
  /** How long a point of the line lasts. */
  lasts: 420,
  /** Its width at the pointer. */
  width: 7,
  /** Sparks to a click, and how long the longest burns. */
  sparks: 14,
  burns: 620,
};
/** How fast a spark leaves, at most, and how it falls (px/s, px/s²). */
const THROW = 420;
const FALL = 1100;

export type Point = { x: number; y: number; life: number };
export type Spark = Point & { vx: number; vy: number };

export function createTrail() {
  const next = rng(33);
  let points: { x: number; y: number; t: number }[] = [];
  let burning: { x: number; y: number; vx: number; vy: number; t: number; burns: number }[] = [];
  return {
    add(x: number, y: number, t: number) {
      points.push({ x, y, t });
    },
    /** The line as it is now, from its end to the pointer; `life` is 1 where it was just now, and 0 where it is gone. */
    at(now: number): Point[] {
      points = points.filter((p) => now - p.t < TRAIL.lasts);
      return points.map(({ x, y, t }) => ({ x, y, life: Math.min(1, 1 - (now - t) / TRAIL.lasts) }));
    },
    burst(x: number, y: number, t: number) {
      for (let i = 0; i < TRAIL.sparks; i++) {
        const way = ((i + next()) / TRAIL.sparks) * Math.PI * 2;
        const v = THROW * (0.35 + 0.65 * next());
        burning.push({ x, y, vx: Math.cos(way) * v, vy: Math.sin(way) * v - 0.3 * THROW, t, burns: TRAIL.burns * (0.7 + 0.3 * next()) });
      }
    },
    sparks(now: number): Spark[] {
      burning = burning.filter((s) => now - s.t < s.burns);
      return burning.map((s) => {
        const dt = Math.max(0, now - s.t) / 1000;
        return { x: s.x + s.vx * dt, y: s.y + s.vy * dt + 0.5 * FALL * dt * dt, vx: s.vx, vy: s.vy + FALL * dt, life: 1 - (now - s.t) / s.burns };
      });
    },
    busy: (now: number) => points.some((p) => now - p.t < TRAIL.lasts) || burning.some((s) => now - s.t < s.burns),
    clear() {
      points = [];
      burning = [];
    },
  };
}

/** The outline of a line that narrows with its life, `width` px wide where that is 1: up one side and down the other. */
export function ribbon(line: readonly Point[], width: number): [number, number][] {
  const sides: [[number, number][], [number, number][]] = [[], []];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    if (!long) return;
    const half = (width * p.life * p.life) / 2;
    const [nx, ny] = [(-(b.y - a.y) / long) * half, ((b.x - a.x) / long) * half];
    sides[0].push([p.x + nx, p.y + ny]);
    sides[1].push([p.x - nx, p.y - ny]);
  });
  return [...sides[0], ...sides[1].reverse()];
}
