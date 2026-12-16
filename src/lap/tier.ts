import type { Flags } from "./flags";

/** Quality tiers (spec 6.5). */
export type Tier = "low" | "med" | "high";

/** maxDpr caps the pixel ratio, renderScale draws below it, and density scales the decorative scenery
    (trees, dust): never what the story needs. */
export const TIERS: Record<Tier, { maxDpr: number; renderScale: number; msaa: boolean; density: number }> = {
  low: { maxDpr: 1, renderScale: 0.75, msaa: false, density: 0.45 },
  med: { maxDpr: 1.5, renderScale: 1, msaa: true, density: 1 },
  high: { maxDpr: 2, renderScale: 1, msaa: true, density: 1.6 },
};

/** ?q decides when given; otherwise phones (a coarse pointer on a small screen) get the low tier. */
export function chooseTier(flags: Flags, env: { coarse: boolean; minDim: number }): Tier {
  if (flags.q) return flags.q;
  return env.coarse && env.minDim < 700 ? "low" : "med";
}
