import { expect, test } from "@playwright/test";
import { lap, site } from "../src/content";
import { axe } from "./helpers";

/** The lap, with the WebGL checks skipped so it can be tested on browsers with software GL. */
const LAP = "/?force3d";

test.describe("the gate", () => {
  test("reduced motion goes to the basic page, keeping the place", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/#resume-analyzer");
    await expect(page).toHaveURL(/\/basic\.html#resume-analyzer$/);
    await ctx.close();
  });

  test("without JavaScript, the basic page reads", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/basic\.html$/);
    await expect(page.locator("#contact")).toContainText(site.email);
    await ctx.close();
  });

  test("the basic page offers the 3D version when motion is welcome", async ({ page }) => {
    await page.goto("/basic.html");
    const link = page.getByRole("link", { name: lap.version3d });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "./");
  });

  test("the basic page doesn't offer the 3D version with reduced motion", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/basic.html");
    await expect(page.getByRole("link", { name: lap.version3d })).toBeHidden();
    await ctx.close();
  });
});

test.describe("the lap page", () => {
  test("passes axe at the top", async ({ page }) => {
    await page.goto(LAP, { waitUntil: "networkidle" });
    expect(await axe(page)).toEqual([]);
  });

  test("a deep link lands exactly at the start of its chapter", async ({ page }) => {
    await page.goto(`${LAP}#vehicle-counter`, { waitUntil: "networkidle" });
    // Its panel pads for the HUD itself, so the section's top meets the top of the screen: the scroll
    // position is the chapter's start, and the camera can be placed from it.
    const top = await page.locator("#vehicle-counter").evaluate((e) => e.getBoundingClientRect().top);
    expect(Math.abs(top)).toBeLessThan(1);
  });

  test("no sideways scrolling", async ({ page }) => {
    await page.goto(LAP);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("the scam checker works on the lap, as the tool does", async ({ page }) => {
    await page.goto(LAP);
    const card = page.locator("#scam-detection [data-checker]");
    await card.scrollIntoViewIfNeeded();
    await card.getByRole("button", { name: "try a sample" }).click();
    await expect(card.locator("[data-try-score]")).toHaveText("100");
    await expect(card).toContainText("High risk");
  });

  test("Tab reaches every control in reading order, each on screen and uncovered", async ({ page }) => {
    await page.goto(LAP, { waitUntil: "networkidle" });
    const seen: string[] = [];
    let reachedEnd = false;
    for (let i = 0; i < 120 && !reachedEnd; i++) {
      await page.keyboard.press("Tab");
      const r = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const b = el.getBoundingClientRect();
        const x = b.left + b.width / 2;
        const y = b.top + b.height / 2;
        const hit = document.elementFromPoint(x, y);
        return {
          label: `${el.tagName} ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 50)}`,
          href: el.getAttribute("href"),
          inView: x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight,
          uncovered: !!hit && (hit === el || el.contains(hit)),
        };
      });
      if (!r) continue;
      expect(r.inView, r.label).toBe(true);
      expect(r.uncovered, r.label).toBe(true);
      seen.push(r.label);
      reachedEnd = r.href === "#grid" && r.label.endsWith(lap.again);
    }
    expect(reachedEnd, seen.join(" | ")).toBe(true);
    // The way out comes first.
    expect(seen[0]).toContain(lap.skip);
  });
});
