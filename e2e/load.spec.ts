import { expect, test } from "@playwright/test";
import { running } from "./lap-helpers";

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
