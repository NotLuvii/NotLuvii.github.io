import { isLight, type Tier } from "../tier";

/** The look's passes, in the spec's order (6.4). The composite carries tone mapping, grain, vignette,
    chromatic aberration, the warp, the liquid behind the pointer and the heat haze; bloom, ambient occlusion, depth of field, smoke and streaks have targets of their own. */
export type FxName = "tone" | "bloom" | "grain" | "vignette" | "ao" | "dof" | "ca" | "warp" | "liquid" | "haze" | "smoke" | "streaks" | "dirt";
export const ALL_FX: readonly FxName[] = ["tone", "bloom", "grain", "vignette", "ao", "dof", "ca", "warp", "liquid", "haze", "smoke", "streaks", "dirt"];

/** What the low tier leaves out to hold 30 fps on a mid-range phone: ambient occlusion (the car has its own baked in), depth of field (spec 6.5), the
    streaks with their lens dirt (the plan's call), and the liquid, which needs a pointer that hovers. */
const LOW_OFF: readonly FxName[] = ["ao", "dof", "liquid", "streaks", "dirt"];

/** The passes a tier runs, in order; `only` (from ?fx) narrows them and never adds one the tier leaves out. */
export function fxFor(tier: Tier, only?: readonly FxName[] | "none"): FxName[] {
  if (only === "none") return [];
  return ALL_FX.filter((n) => !(isLight(tier) && LOW_OFF.includes(n)) && (!only || only.includes(n)));
}
