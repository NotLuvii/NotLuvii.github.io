import { expect, test, type Page } from "@playwright/test";
import { axe } from "./helpers";
import { revealed, running } from "./lap-helpers";

/* How the lap loads after its first frame: its models, photos and surfaces, in parts, the visitor's chapter
   first and then ahead in lap order. force3d: the test browsers draw WebGL in software. */
const LAP = "/?force3d&q=low&still";

const file = (url: string) => url.split("?")[0].split("/").pop() as string;

test.describe("loading by chapter", () => {
  test("a deep link loads its chapter first", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => asked.push(file(r.url())));
    await page.goto(`${LAP}#paddock`);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.props), { timeout: 60_000 }).not.toBe("loading");
    await expect.poll(() => page.evaluate(() => window.__lap!.surfaces), { timeout: 60_000 }).not.toBe("loading");
    const at = (name: string) => {
      const i = asked.indexOf(name);
      expect(i, `${name} was asked for`).toBeGreaterThanOrEqual(0);
      return i;
    };
    for (const own of ["paddock.glb", "car-cover.glb"])
      for (const later of ["bridge.glb", "tower.glb", "screen.glb"]) expect(at(own), `${own} before ${later}`).toBeLessThan(at(later));
    expect(at("asphalt_track-color.ktx2")).toBeLessThan(at("asphalt_pit_lane-color.ktx2"));
  });

  test("the whole lap still arrives", async ({ page }) => {
    test.slow();
    let decoders = 0;
    page.on("worker", () => decoders++);
    await page.goto(LAP);
    await running(page);
    await expect
      .poll(() => page.evaluate(() => ({ props: window.__lap!.props, photos: window.__lap!.photos, surfaces: window.__lap!.surfaces })), { timeout: 60_000 })
      .toEqual({ props: "loaded", photos: 8, surfaces: "loaded" });
    const parts = await page.evaluate(() => window.__lap!.parts());
    expect(Object.keys(parts).length).toBeGreaterThan(0);
    expect(Object.entries(parts).filter(([, s]) => s !== "loaded")).toEqual([]);
    // With everything in, the texture decoder and its worker are let go.
    expect(decoders).toBeGreaterThan(0);
    await expect.poll(() => page.workers().length).toBe(0);
  });
});

/** Holds every request for a file until the test lets it go. */
const hold = async (page: Page, pattern: string) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(pattern, async (r) => {
    await gate;
    await r.continue();
  });
  return release;
};
const scene = (page: Page) => page.evaluate(() => document.documentElement.dataset.scene);
const value = async (page: Page) => Number(await page.locator("[data-loader]").getAttribute("aria-valuenow"));
const veil = (page: Page) => page.locator("[data-veil]").evaluate((el) => Number(getComputedStyle(el).opacity));
const TRACK = "**/asphalt_track-color.ktx2";

test.describe("the loader and the veil", () => {
  test("the loader counts what arrives", async ({ page }) => {
    const release = await hold(page, TRACK);
    await page.goto(LAP);
    await running(page);
    // One reading of all three: some of the first chapter is in, not all, and the scene is still covered.
    await page.waitForFunction(
      () => {
        const now = Number(document.querySelector("[data-loader]")?.getAttribute("aria-valuenow"));
        const veil = document.querySelector("[data-veil]");
        return now >= 1 && now <= 99 && document.documentElement.dataset.scene === "loading" && !!veil && getComputedStyle(veil).opacity === "1";
      },
      null,
      { timeout: 10_000 },
    );
    expect(await page.evaluate(() => window.__lap!.scene)).toBe("loading");
    release();
    await expect.poll(() => scene(page), { timeout: 20_000 }).toBe("ready");
    expect(await value(page)).toBe(100);
    await expect.poll(() => veil(page)).toBe(0);
    await expect(page.locator("[data-loader]")).toBeHidden();
    expect(await page.evaluate(() => performance.getEntriesByName("lap:scene-ready").length)).toBe(1);
  });

  test("a file that fails still lets the scene in", async ({ page }) => {
    await page.route("**/gantry.glb", (r) => r.abort());
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => scene(page), { timeout: 20_000 }).toBe("ready");
    await expect.poll(() => page.evaluate(() => window.__lap!.parts()["prop:gantry"]), { timeout: 20_000 }).toBe("failed");
    const boxes = await page.evaluate(() => window.__lap!.boxes());
    expect(Object.entries(boxes).filter(([name, shown]) => shown && name.startsWith("landmark:grid:")).length).toBeGreaterThan(0);
  });

  test("the veil lifts 3 s after the first frame whatever is missing", async ({ page }) => {
    await page.route(TRACK, () => undefined);
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => scene(page), { timeout: 20_000 }).toBe("ready");
    // Timed in the page by its own marks: how busy the machine is can delay the lift, never hasten it.
    const waited = await page.evaluate(() => performance.getEntriesByName("lap:scene-ready")[0].startTime - performance.getEntriesByName("lap:first-frame")[0].startTime);
    expect(waited).toBeGreaterThanOrEqual(2900);
    expect(waited).toBeLessThan(5000);
    expect(await value(page)).toBeLessThan(100);
    await expect.poll(() => veil(page)).toBe(0);
    await expect(page.locator("[data-loader]")).toBeHidden();
  });

  test("the text reads while loading", async ({ page }) => {
    // The cap is held off too, so the page is still loading for as long as axe takes.
    await page.addInitScript(() => {
      const real = window.setTimeout;
      window.setTimeout = ((f: TimerHandler, ms?: number, ...a: unknown[]) => real(f, ms === 3000 ? 60_000 : ms, ...a)) as typeof window.setTimeout;
    });
    const release = await hold(page, TRACK);
    await page.goto(LAP);
    await running(page);
    await expect(page.locator("#grid h1")).toBeVisible();
    await revealed(page);
    expect(await axe(page)).toEqual([]);
    expect(await scene(page)).toBe("loading");
    release();
    await expect.poll(() => scene(page), { timeout: 20_000 }).toBe("ready");
  });
});
