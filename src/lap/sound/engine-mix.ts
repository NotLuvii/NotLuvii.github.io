import { STOP_IDS } from "./mix";
import { chapterAt } from "../chapters";

/* How the V10's three loops and the garage behind them are mixed. Pure numbers: no audio here. */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);

/** Where on the revs (0–1) one loop has given way to the next. */
const [TO_LOW, TO_HIGH] = [0.3, 0.85];
/** How loud the engine is ticking over, and flat out: it stands behind the words, and comes forward with speed. */
const [REST, FLAT] = [0.09, 0.5];

export type EngineMix = { idle: number; low: number; high: number; rate: number };

/** The level of each loop at these revs, and how fast they all run (their pitch). */
export function engineAt(revs: number): EngineMix {
  const r = clamp01(revs);
  const loud = REST + (FLAT - REST) * smooth(r);
  // Two loops at a time, as loud together as either alone.
  const up = (clamp01(r / TO_LOW) * Math.PI) / 2;
  const over = (clamp01((r - TO_LOW) / (TO_HIGH - TO_LOW)) * Math.PI) / 2;
  const flat = (x: number) => (Math.abs(x) < 1e-9 ? 0 : x);
  return { idle: flat(loud * Math.cos(up)), low: flat(loud * Math.sin(up) * Math.cos(over)), high: flat(loud * Math.sin(up) * Math.sin(over)), rate: 0.9 + 0.3 * r };
}

/** The filter the V10 is heard through, Hz: from the other side of the garage wall. It opens a little with the revs, so
    that the engine's own note, which climbs, always comes through, and never as far as the song's. */
export const engineCutoff = (revs: number): number => 420 * (1000 / 420) ** clamp01(revs);

/** The same mix when some loops aren't there: each missing one's share goes to its nearest neighbour that is. */
export function among(m: EngineMix, have: { idle: boolean; low: boolean; high: boolean }): EngineMix {
  const out = { idle: 0, low: 0, high: 0, rate: m.rate };
  const near = { idle: ["idle", "low", "high"], low: ["low", "high", "idle"], high: ["high", "low", "idle"] } as const;
  for (const loop of ["idle", "low", "high"] as const) {
    const to = near[loop].find((l) => have[l]);
    if (to) out[to] = Math.hypot(out[to], m[loop]);
  }
  return out;
}

const GARAGE = new Set(["pit-lane", "paddock"].map((id) => STOP_IDS.findIndex((s) => s === id)));
/** How far into a chapter the garage takes to be heard whole. */
const COMES = 0.12;
/** How much of the garage is heard at lap progress t, 0–1. */
export function ambienceAt(t: number): number {
  const { index, local } = chapterAt(t);
  if (!GARAGE.has(index)) return 0;
  const from = GARAGE.has(index - 1) ? 1 : smooth(clamp01(local / COMES));
  const to = GARAGE.has(index + 1) ? 1 : smooth(clamp01((1 - local) / COMES));
  return Math.min(from, to);
}

/** A recording as a loop: its last `fold` samples are laid over its first, one fading as the other comes, so its
    end runs on into its start. MP3's own padding goes the same way. */
export function seamless(x: Float32Array, fold: number): Float32Array {
  const n = Math.round(fold);
  if (x.length < 3 * n) return x;
  const out = x.slice(0, x.length - n);
  for (let i = 0; i < n; i++) {
    const k = (i / n) * (Math.PI / 2);
    out[i] = x[i] * Math.sin(k) + x[x.length - n + i] * Math.cos(k);
  }
  return out;
}
