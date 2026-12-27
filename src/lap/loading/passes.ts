import type { FxName } from "../look/fx";
import type { Stage } from "../stage";
import { isLight, type Tier } from "../tier";

/* The passes that come in chunks of their own once the first parts are in (spec 9), one after the other: the smoke
   the light is seen in, the depth of field, the streaks with the lens dirt, and the ambient occlusion. Only the smoke comes on the low tier, whose looks haven't got the others. */

const part = (name: string, load: () => Promise<unknown>, stage: Stage) =>
  load()
    .then(() => void (stage.stale = true))
    .catch((e: unknown) => console.warn(`The ${name} didn't load, so the lap draws without it.`, e));

export async function loadPasses(stage: Stage, fx: readonly FxName[], tier: Tier): Promise<void> {
  if (fx.includes("smoke")) await part("smoke", () => import("../look/smoke-pass").then(({ createSmoke }) => stage.post.add(createSmoke(stage.renderer, isLight(tier)))), stage);
  if (fx.includes("dof")) await part("depth of field", () => import("../look/dof").then(({ createDof }) => stage.post.add(createDof(stage.renderer, tier === "high" ? 1 : 0.5))), stage);
  if (fx.includes("streaks") || fx.includes("dirt"))
    await part(
      "streak pass",
      () =>
        import("../look/streaks").then(async ({ createStreaks, lensDirt }) => {
          if (fx.includes("streaks")) await stage.post.add(createStreaks(stage.renderer));
          if (fx.includes("dirt")) stage.post.setDirt(lensDirt());
        }),
      stage,
    );
  if (fx.includes("ao")) await part("ambient occlusion", () => import("../look/ao").then(({ createAo }) => stage.post.add(createAo(stage.renderer))), stage);
}
