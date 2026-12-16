import { expect, test } from "@playwright/test";
import { lap } from "../src/content";
import { canvasStats, running } from "./lap-helpers";

/* The look: the post-processing chain behind the lap (spec 6.4). These run at q=med, where every pass
   is on, unless a test says otherwise. */
const MED = "/?force3d&q=med";
const look = (page: import("@playwright/test").Page) => page.evaluate(() => window.__lap!.look());

test.describe("the look", () => {
  test("the lap draws through the pass chain", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(MED);
    await running(page);
    expect((await look(page)).passes[0]).toBe("tone");
    await expect.poll(async () => (await canvasStats(page)).spread).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });

  test("?fx=none draws straight to the screen", async ({ page }) => {
    await page.goto(`${MED}&fx=none`);
    await running(page);
    expect((await look(page)).passes).toEqual([]);
    await expect.poll(async () => (await canvasStats(page)).spread).toBeGreaterThan(20);
  });

  test("a GPU without half-float targets gets the plain lap, and one warning", async ({ page }) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "warning" && warnings.push(m.text()));
    await page.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype as unknown as { getExtension(name: string): unknown };
      const get = proto.getExtension;
      proto.getExtension = function (this: unknown, name: string) {
        return name === "EXT_color_buffer_float" || name === "EXT_color_buffer_half_float" ? null : get.call(this, name);
      };
    });
    await page.goto(MED);
    await running(page);
    expect((await look(page)).passes).toEqual([]);
    await expect.poll(async () => (await canvasStats(page)).spread).toBeGreaterThan(20);
    expect(warnings.filter((w) => /half-float/i.test(w))).toHaveLength(1);
    await expect(page.locator(`#${lap.stops[0].id} h1`)).toBeVisible();
    expect(errors).toEqual([]);
  });
});
