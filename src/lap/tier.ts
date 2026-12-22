import type { Flags } from "./flags";

/** Quality tiers (spec 6.5). "low" is where phones start; "min" is the same with fewer pixels, for one that
    can't hold 30 frames a second. */
export type Tier = "min" | "low" | "med" | "high";
/** The two light tiers: smaller files and pictures, fewer passes, no moving shadows, 30 frames a second. */
export const isLight = (tier: Tier) => tier === "low" || tier === "min";

/** maxDpr caps the pixel ratio, and renderScale draws below it. */
export const TIERS: Record<Tier, { maxDpr: number; renderScale: number; msaa: boolean }> = {
  min: { maxDpr: 1, renderScale: 0.75, msaa: false },
  low: { maxDpr: 1.5, renderScale: 1, msaa: true },
  med: { maxDpr: 1.5, renderScale: 1, msaa: true },
  high: { maxDpr: 2, renderScale: 1, msaa: true },
};

/** ?q decides when given; otherwise phones (a coarse pointer on a small screen) get the low tier. */
export function chooseTier(flags: Flags, env: { coarse: boolean; minDim: number }): Tier {
  if (flags.q) return flags.q;
  return env.coarse && env.minDim < 700 ? "low" : "med";
}
