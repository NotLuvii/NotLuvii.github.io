import { expect, test } from "@playwright/test";
import { lap, site } from "../src/content";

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
