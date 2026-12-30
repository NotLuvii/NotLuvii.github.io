import { expect, type Page } from "@playwright/test";
import { lap, pit } from "../src/content";
import { BEATS, globalT } from "../src/lap/chapters";
import { standsAt } from "../tests/lap-stands";

/* The lap's browser-test helpers, shared by lap.spec.ts and look.spec.ts. */

export type Lap = { t: number; target: number; velocity: number; chapter: number; keys: number[]; frames: number; redraw(): void };

export const lapState = (page: Page) => page.evaluate(() => {
  const l = (window as unknown as { __lap: Lap }).__lap;
  return { t: l.t, target: l.target, velocity: l.velocity, chapter: l.chapter, keys: l.keys, frames: l.frames };
});
export const running = (page: Page) => expect(page.locator("html[data-lap=running]")).toHaveCount(1, { timeout: 60_000 });
/** Waits until the models and the surfaces have all arrived (or failed): they load in lap order
    from the visitor's chapter, so any of them may be last. And until the veil has gone, so a screenshot
    shows the scene, not the page's background over it. */
export const settled = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(
          () => window.__lap!.props !== "loading" && window.__lap!.surfaces !== "loading" && document.querySelector<HTMLElement>("[data-veil]")!.hidden,
        ),
      { timeout: 90_000 },
    )
    .toBe(true);
/** The reflections the lap makes: one for each stop, and one more for each of the pit lane's projects after its first. */
export const STUDIOS = lap.stops.length + pit.length - 1;
/** A small window, for tests of what the lap does rather than how it looks: the software renderer draws it
    several times sooner, and the camera moves by the frame (at most a tenth of a second each). */
export const SMALL = { width: 640, height: 400 };
/** The project's own window, made smaller in the same shape: the same things are in every frame, drawn sooner. */
export const smaller = async (page: Page) => {
  const { width, height } = page.viewportSize()!;
  const k = 640 / Math.max(width, height);
  await page.setViewportSize({ width: Math.round(width * k), height: Math.round(height * k) });
};
/** Waits until the camera has come to rest where the scroll put it: some 35 frames, so on a small CI machine,
    at a frame every two seconds, over a minute. */
export const atRest = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(async () => {
          // The lap reads the scroll as it draws: on a slow computer it would still be at rest where it was before.
          for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
          return window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0;
        }),
      { timeout: 120_000 },
    )
    .toBe(true);
/** Scrolls to the middle of a chapter: halfway between its section's top and the next one's (or the end). */
export const toMiddle = (page: Page, id: string) =>
  page.evaluate((id) => {
    const tops = [...document.querySelectorAll<HTMLElement>("#track > section.stop")].map((s) => ({ id: s.id, top: s.getBoundingClientRect().top + scrollY }));
    const i = tops.findIndex((s) => s.id === id);
    const end = i + 1 < tops.length ? tops[i + 1].top : document.documentElement.scrollHeight - innerHeight;
    scrollTo(0, (tops[i].top + end) / 2);
  }, id);

/** The canvas's darkest-to-brightest spread and its mean brightness (each 0–765), read in an animation
    frame right after the lap's own render: the lap only draws when something moves, so this asks it to
    redraw, then reads in the same frame, while the frame's drawing buffer is still intact (no
    preserveDrawingBuffer needed). A spread of 0 means a flat colour. */
export const canvasStats = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ spread: number; mean: number }>((resolve) => {
        (window as unknown as { __lap: Lap }).__lap.redraw();
        requestAnimationFrame(() => {
          const c = document.createElement("canvas");
          c.width = c.height = 64;
          const ctx = c.getContext("2d")!;
          ctx.drawImage(document.getElementById("gl") as HTMLCanvasElement, 0, 0, 64, 64);
          const d = ctx.getImageData(0, 0, 64, 64).data;
          let lo = 765;
          let hi = 0;
          let sum = 0;
          for (let i = 0; i < d.length; i += 4) {
            const v = d[i] + d[i + 1] + d[i + 2];
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
            sum += v;
          }
          resolve({ spread: hi - lo, mean: sum / (d.length / 4) });
        });
      })
  );
export const canvasSpread = async (page: Page) => (await canvasStats(page)).spread;
/** Waits until no panel is partway through coming or going (src/lap/panels.ts), nor any label of the strip, nor words on
    their way from one to the next (src/lap/glide.ts, src/lap/acts.ts):
    their contrast is measured at full strength. */
export const revealed = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(
          () =>
            [...document.querySelectorAll<HTMLElement>("html[data-live] .panel")].filter((p) => {
              const at = Number(p.style.getPropertyValue("--at"));
              return at > 0 && at < 1;
            }).length + document.getAnimations().filter((a) => a.playState !== "finished" && (a.effect as KeyframeEffect | null)?.target?.closest(".map, .panel, .act, dialog")).length,
        ),
      { timeout: 10_000 },
    )
    .toBe(0);
/** Every panel of the lap: its stop, its place among the stop's, and the lap progress where it stands in full. */
export const PANELS = lap.stops.flatMap((s, i) => Array.from({ length: BEATS[s.id] }, (_, b) => ({ stop: s.id, beat: b, t: globalT(i, standsAt(s.id, b)) })));
/** Goes straight to a lap progress, camera and all, and waits until it is drawn. */
export const goTo = async (page: Page, t: number) => {
  await page.evaluate((t) => (window.__lap!.to(t), window.__lap!.redraw()), t);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
};
/** To the pit lane's panel with the checker's button: the scam detector's second, one scroll past its name. */
export const toChecker = async (page: Page) => {
  await running(page);
  await goTo(page, PANELS.find((p) => p.stop === "pit-lane" && p.beat === 1)!.t);
  await revealed(page);
};
