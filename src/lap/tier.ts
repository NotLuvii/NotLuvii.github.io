import type { Flags } from "./flags";

/** Quality tiers (spec 6.5). */
export type Tier = "low" | "med" | "high";

export const TIERS: Record<Tier, { maxDpr: number; renderScale: number; msaa: boolean }> = {
  low: { maxDpr: 1, renderScale: 0.75, msaa: false },
  med: { maxDpr: 1.5, renderScale: 1, msaa: true },
  high: { maxDpr: 2, renderScale: 1, msaa: true },
};

/** ?q decides when given; otherwise phones (a coarse pointer on a small screen) get the low tier. */
export function chooseTier(flags: Flags, env: { coarse: boolean; minDim: number }): Tier {
  if (flags.q) return flags.q;
  return env.coarse && env.minDim < 700 ? "low" : "med";
}
