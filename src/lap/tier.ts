import type { Flags } from "./flags";

/** Quality tiers (spec 6.5). "low" is where phones start; "min" is the same with fewer pixels, for one that
    can't hold 30 frames a second. "med" is where desktops start; "lean" is the same with fewer pixels, for one that
    can't hold 60. */
export type Tier = "min" | "low" | "lean" | "med" | "high";
/** The two light tiers: smaller files and pictures, fewer passes, 30 frames a second. */
export const isLight = (tier: Tier) => tier === "low" || tier === "min";

/** maxDpr caps the pixel ratio, and renderScale draws below it; `pixels` is the most drawn in all, on a screen of any
    size. The picture's cost is nearly all in its pixels: at 2560 × 1600 a laptop's built-in graphics took 24 ms a
    frame, and at 1920 × 1200 half that. The page's own words are always as sharp as the screen. */
export const TIERS: Record<Tier, { maxDpr: number; renderScale: number; msaa: boolean; pixels: number }> = {
  min: { maxDpr: 1, renderScale: 0.75, msaa: false, pixels: 1440 * 900 },
  low: { maxDpr: 1.5, renderScale: 1, msaa: true, pixels: 1440 * 900 },
  lean: { maxDpr: 1.5, renderScale: 1, msaa: true, pixels: 1440 * 900 },
  med: { maxDpr: 1.5, renderScale: 1, msaa: true, pixels: 1920 * 1200 },
  high: { maxDpr: 2, renderScale: 1, msaa: true, pixels: Infinity },
};

/** The pixel ratio to draw a picture of this size at (CSS pixels), on a screen with this ratio of its own. */
export function pixelRatio(tier: Tier, dpr: number, width: number, height: number): number {
  const { maxDpr, renderScale, pixels } = TIERS[tier];
  return Math.min(dpr, maxDpr, Math.sqrt(pixels / Math.max(1, width * height))) * renderScale;
}

const ORDER: readonly Tier[] = ["min", "low", "lean", "med", "high"];
const KEY = "lap-tier";
/** What the watchdog has lowered the quality to in this visit, so that each page doesn't find out again; undefined
    where it hasn't, or where storage is blocked. Neither throws. */
export function keptTier(storage: Pick<Storage, "getItem"> | null): Tier | undefined {
  try {
    const v = storage?.getItem(KEY) as Tier;
    return ORDER.includes(v) ? v : undefined;
  } catch {
    return undefined;
  }
}
export function keepTier(storage: Pick<Storage, "setItem"> | null, tier: Tier): void {
  try {
    storage?.setItem(KEY, tier);
  } catch {
    // Blocked: the next page finds out for itself.
  }
}
/** This visit's storage, or null where it is blocked. */
export const visit = (): Storage | null => {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
};

/** ?q decides when given; otherwise phones (a coarse pointer on a small screen) get the low tier, and any device no more
    than it was lowered to earlier in the visit (`kept`; not with ?force3d, whose tier stays put). */
export function chooseTier(flags: Flags, env: { coarse: boolean; minDim: number }, kept?: Tier): Tier {
  if (flags.q) return flags.q;
  const own: Tier = env.coarse && env.minDim < 700 ? "low" : "med";
  return kept && !flags.force3d && ORDER.indexOf(kept) < ORDER.indexOf(own) ? kept : own;
}
