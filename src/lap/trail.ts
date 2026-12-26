import { rng } from "./random";

/* The light the pointer leaves behind it, as a car's lamp does on a long exposure: a line that tapers off where it
   has been; and the sparks a click strikes. Only the numbers, in CSS pixels and milliseconds: cursor.ts draws them. */

export const TRAIL = {
  /** How long a point of the line lasts. */
  lasts: 520,
  /** Its width at the pointer. */
  width: 15,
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

/** How far apart the smoothed line's points are, at most (px), and how many times their corners are evened out. */
const STEP = 5;
const EVENED = 6;
/** The line's far end comes to a point over this length, however short a while ago the pointer was there (px). */
const TIP = 90;

/** The line through the places the mouse reported, which can be a hand's breadth apart: curved between them (a
    centripetal Catmull-Rom, which never loops back), in even steps, and with the small shakes taken out. */
export function smooth(line: readonly Point[]): Point[] {
  // A place reported twice gives no direction: the later one stands for both.
  const at: Point[] = [];
  for (const p of line) {
    const was = at.at(-1);
    if (was && Math.hypot(p.x - was.x, p.y - was.y) < 0.5) at[at.length - 1] = { ...was, life: p.life };
    else at.push(p);
  }
  if (at.length < 2) return at;
  const gap = (a: Point, b: Point) => Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y));
  let out: Point[] = [];
  for (let i = 0; i < at.length - 1; i++) {
    const [a, b, c, d] = [at[i - 1], at[i], at[i + 1], at[i + 2]];
    const g = gap(b, c);
    /** How the curve leaves b and comes into c, on one axis. */
    const out1 = (k: "x" | "y") => (a ? ((b[k] - a[k]) / gap(a, b) - (c[k] - a[k]) / (gap(a, b) + g) + (c[k] - b[k]) / g) * g : c[k] - b[k]);
    const in2 = (k: "x" | "y") => (d ? ((c[k] - b[k]) / g - (d[k] - b[k]) / (g + gap(c, d)) + (d[k] - c[k]) / gap(c, d)) * g : c[k] - b[k]);
    const [mx, my, nx, ny] = [out1("x"), out1("y"), in2("x"), in2("y")];
    const steps = Math.ceil((g * g) / STEP);
    for (let j = 0; j < steps; j++) {
      const u = j / steps;
      const [u2, u3] = [u * u, u * u * u];
      const on = (p: number, q: number, m: number, n: number) => (2 * u3 - 3 * u2 + 1) * p + (u3 - 2 * u2 + u) * m + (3 * u2 - 2 * u3) * q + (u3 - u2) * n;
      out.push({ x: on(b.x, c.x, mx, nx), y: on(b.y, c.y, my, ny), life: b.life + (c.life - b.life) * u });
    }
  }
  out.push(at.at(-1)!);
  for (let n = 0; n < EVENED; n++)
    out = out.map((p, i) => {
      const [a, b] = [out[i - 1], out[i + 1]];
      return a && b ? { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4, life: p.life } : p;
    });
  return out;
}

/** How wide the line is at each of its points, of its width at the pointer: it narrows with its life, and to its tip. */
export function widths(line: readonly Point[]): number[] {
  let along = 0;
  return line.map((p, i) => {
    if (i) along += Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y);
    const tip = Math.min(1, along / TIP);
    return p.life * (1.5 - 0.5 * p.life) * tip * (2 - tip);
  });
}

/** The outline of a line `width` px wide at the pointer and round there: up one side, round the end and down the other. */
export function ribbon(line: readonly Point[], width: number, wide = widths(line)): [number, number][] {
  const sides: [[number, number][], [number, number][]] = [[], []];
  const round: [number, number][] = [];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    if (!long) return;
    const half = (width / 2) * wide[i];
    const [nx, ny] = [(-(b.y - a.y) / long) * half, ((b.x - a.x) / long) * half];
    sides[0].push([p.x + nx, p.y + ny]);
    sides[1].push([p.x - nx, p.y - ny]);
    if (i === line.length - 1)
      for (let k = 1; k < 12; k++) {
        const [c, s] = [Math.cos((k / 12) * Math.PI), Math.sin((k / 12) * Math.PI)];
        round.push([p.x + nx * c + ny * s, p.y + ny * c - nx * s]);
      }
  });
  return [...sides[0], ...round, ...sides[1].reverse()];
}
