import { isLight, type Tier } from "../tier";

/** The look's passes, in the spec's order (6.4). The composite carries tone mapping, grain, vignette,
    chromatic aberration and the warp; bloom, depth of field and streaks have targets of their own. */
export type FxName = "tone" | "bloom" | "grain" | "vignette" | "dof" | "ca" | "warp" | "streaks" | "dirt";
export const ALL_FX: readonly FxName[] = ["tone", "bloom", "grain", "vignette", "dof", "ca", "warp", "streaks", "dirt"];

/** What the low tier leaves out to hold 30 fps on a mid-range phone: depth of field (spec 6.5), and the
    streaks with their lens dirt (the plan's call). */
const LOW_OFF: readonly FxName[] = ["dof", "streaks", "dirt"];

/** The passes a tier runs, in order; `only` (from ?fx) narrows them and never adds one the tier leaves out. */
export function fxFor(tier: Tier, only?: readonly FxName[] | "none"): FxName[] {
  if (only === "none") return [];
  return ALL_FX.filter((n) => !(isLight(tier) && LOW_OFF.includes(n)) && (!only || only.includes(n)));
}
