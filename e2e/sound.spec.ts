import { expect, test, type Page } from "@playwright/test";
import { axe } from "./helpers";
import { atRest, revealed, running, toMiddle } from "./lap-helpers";

/* Phase 6: sound. Off until the visitor chooses it (spec 5.1, 5.7). */

const LAP = "/?force3d&q=low&still";
const SOUND_CHUNK = /\/assets\/sound-[^/]+\.js$/;

/** Counts AudioContexts the page makes, in window.__ctxMade. */
const countContexts = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __ctxMade: number; AudioContext: typeof AudioContext };
    w.__ctxMade = 0;
    const Real = w.AudioContext;
    w.AudioContext = class extends Real {
      constructor(o?: AudioContextOptions) {
        super(o);
        w.__ctxMade++;
      }
    };
  });
/** Makes localStorage throw on every read and write, as a blocked one does. */
const blockStorage = (page: Page) =>
  page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    Storage.prototype.setItem = () => {
      throw new DOMException("blocked", "SecurityError");
    };
  });
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("lap-sound"));

test.describe("the sound choice", () => {
  test("a first visit offers the choice, and nothing sounds or downloads before it", async ({ page }) => {
    await countContexts(page);
    const urls: string[] = [];
    page.on("request", (r) => urls.push(r.url()));
    await page.goto(LAP);
    await running(page);
    await expect(page.locator("[data-entry]")).toBeVisible();
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "false");
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => (window as unknown as { __ctxMade: number }).__ctxMade)).toBe(0);
    expect(urls.filter((u) => SOUND_CHUNK.test(u))).toEqual([]);
    await expect(page.locator('link[rel=modulepreload][href*="/sound-"]')).toHaveCount(0);
  });

  test("Start muted hides the card and is remembered", async ({ page }) => {
    await countContexts(page);
    await page.goto(LAP);
    await running(page);
    await page.locator("[data-enter=off]").click();
    await expect(page.locator("[data-entry]")).toHaveCount(1);
    await expect(page.locator("[data-entry]")).toBeHidden();
    expect(await stored(page)).toBe("off");
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "false");
    await page.reload();
    await running(page);
    await page.waitForTimeout(500);
    await expect(page.locator("[data-entry]")).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { __ctxMade: number }).__ctxMade)).toBe(0);
  });

  test("scrolling past the grid without choosing hides the card but doesn't remember", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await expect(page.locator("[data-entry]")).toBeVisible();
    await toMiddle(page, "scam-detection");
    await atRest(page);
    await expect(page.locator("[data-entry]")).toBeHidden();
    expect(await stored(page)).toBeNull();
    await page.evaluate(() => scrollTo(0, 0));
    await atRest(page);
    await page.reload();
    await running(page);
    await expect(page.locator("[data-entry]")).toBeVisible();
  });

  test("the toggle is a button in the header's tab order", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await page.locator(".wordmark").focus();
    for (let i = 0; i < 5 && !(await page.evaluate(() => document.activeElement?.hasAttribute("data-sound"))); i++) await page.keyboard.press("Tab");
    await expect(page.locator("[data-sound]")).toBeFocused();
    expect(await page.locator("[data-sound]").evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
    await page.keyboard.press("Tab");
    await expect(page.locator(".hud .basic-link")).toBeFocused();
  });

  for (const width of [320, 375, 412]) {
    test(`the header's controls and the card all fit at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(LAP);
      await running(page);
      await expect(page.locator("[data-entry]")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // Every control in the header (the skip link waits off screen until focused) and the card's buttons
      // lie on screen, side by side, none over another.
      const boxes = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".hud a:not(.skip), .hud button, [data-entry] button")]
          .filter((e) => getComputedStyle(e).display !== "none")
          .map((e) => {
            const r = e.getBoundingClientRect();
            return { name: e.textContent!.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom };
          }),
      );
      for (const b of boxes) {
        expect(b.left, b.name).toBeGreaterThanOrEqual(0);
        expect(b.right, b.name).toBeLessThanOrEqual(width);
      }
      for (const [i, a] of boxes.entries())
        for (const b of boxes.slice(i + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${a.name} / ${b.name}`).toBe(true);
      // However narrow, the toggle keeps its name.
      await expect(page.getByRole("button", { name: "Sound", exact: true })).toHaveCount(1);
    });
  }

  test("axe passes with the card showing", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await expect(page.locator("[data-entry]")).toBeVisible();
    await revealed(page);
    expect(await axe(page)).toEqual([]);
  });

  test("blocked storage still lets the visitor choose", async ({ page }) => {
    await blockStorage(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(LAP);
    await running(page);
    await page.locator("[data-enter=off]").click();
    await expect(page.locator("[data-entry]")).toBeHidden();
    expect(errors).toEqual([]);
  });
});
