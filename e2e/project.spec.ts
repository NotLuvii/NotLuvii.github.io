import { expect, test, type Page } from "@playwright/test";
import { details, found, lap, site } from "../src/content";
import { beatsOf, cutAt, nextOf, PROJECTS, runOf } from "../src/lap/project/beats";
import { axe } from "./helpers";

/** As for the lap (lap.spec.ts): software rendering, the lightest tier, time held still. */
const FLAGS = "?force3d&q=min&still";
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 700;
const live = async (page: Page, id: string, flags = FLAGS) => {
  await page.goto(`/${id}.html${flags}`);
  await page.waitForFunction(() => window.__project?.scene === "ready", null, { timeout: 40_000 });
};
/** Goes `u` beats in, and waits until the page is there. */
const at = async (page: Page, u: number) => {
  await page.evaluate((u) => window.__project!.to(u), u);
  await expect.poll(() => page.evaluate((u) => Math.abs(window.__project!.u - u), u)).toBeLessThan(0.02);
  await page.waitForTimeout(500);
};
const kind = (id: string, k: string) => beatsOf(id).findIndex((b) => b.kind === k);

test.describe("a project's page, live", () => {
  for (const { id, name } of PROJECTS)
    test(`${name}: every part stands on the screen in turn, and nothing goes wrong`, async ({ page }) => {
      test.slow();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${new URL(r.url()).pathname}`));
      await live(page, id);
      await expect(page.locator("h1")).toHaveText(name);
      const beats = beatsOf(id);
      for (const [i, b] of beats.entries()) {
        if (!b.length) continue;
        await at(page, i === 0 ? 0 : i === beats.length - 1 ? beats.length : i + 0.55);
        const on = page.locator(".panel[data-on]");
        await expect(on, `beat ${i}`).toHaveCount(1);
        await expect(on).toHaveClass(new RegExp(`is-${b.kind}\\b`));
        // Whole on the screen, clear of the header and the strip; or longer than it, and then it rolls.
        const room = await on.evaluate((p) => {
          const [w, hud, map] = [p.querySelector(".words")!, document.querySelector(".hud")!, document.querySelector(".map")!].map((e) => e.getBoundingClientRect());
          return { tall: p.hasAttribute("data-tall"), top: w.top - hud.bottom, bottom: map.top - w.bottom, left: w.left, right: innerWidth - w.right };
        });
        if (!room.tall) for (const [side, by] of Object.entries(room)) if (side !== "tall") expect(by as number, `${b.kind} ${b.nth}, ${side}`).toBeGreaterThan(-24);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

  test("the recording comes forward, plays, and goes", async ({ page }) => {
    const id = "lap-delta";
    await live(page, id);
    const [run, end] = runOf(id);
    const reel = page.locator("[data-reel] canvas");
    const print = () => reel.evaluate((c: HTMLCanvasElement) => {
      const s = document.createElement("canvas");
      s.width = s.height = 24;
      const x = s.getContext("2d")!;
      x.drawImage(c, 0, 0, 24, 24);
      return [...x.getImageData(0, 0, 24, 24).data].join();
    });
    await at(page, 1.5);
    expect(await page.evaluate(() => window.__project!.reel().shown)).toBe(false);
    await at(page, run + 0.7);
    await expect(reel).toBeInViewport({ ratio: isPhone(page) ? 0.4 : 0.95 });
    const before = await print();
    await at(page, run + 1.7);
    await expect.poll(print).not.toBe(before);
    await at(page, end + 0.5);
    expect(await page.evaluate(() => window.__project!.reel().shown)).toBe(false);
    expect(cutAt(id)).toBeLessThan(end);
  });

  test("the strip goes to each part, and says where the page is", async ({ page }) => {
    await live(page, "vehicle-counter");
    for (const part of ["steps", "found", "next", "name"] as const) {
      const link = page.locator(`[data-part-link="${part}"]`);
      await link.focus();
      await page.keyboard.press("Enter");
      await expect(link).toHaveAttribute("aria-current", "step");
      await expect(page.locator(".map [aria-current]")).toHaveCount(1);
      await expect(page.locator(".panel[data-on]")).toHaveCount(1);
    }
  });

  test("the next project's name and its car lead on; All projects leads back to this one on the lap", async ({ page }) => {
    test.slow();
    const id = "stock-predict";
    await live(page, id);
    const next = nextOf(id);
    await at(page, beatsOf(id).length);
    const { width, height } = page.viewportSize()!;
    if (isPhone(page)) await page.touchscreen.tap(width * 0.6, height * 0.3);
    else await page.mouse.click(width * 0.62, height * 0.3);
    await expect(page).toHaveURL(new RegExp(`/${next.id}\\.html$`));
    await page.locator(".hud [data-back]").click();
    await expect(page).toHaveURL(new RegExp(`/#${next.id}$`));
  });

  test("there is always a way out in sight: the header's button, Escape, and the one at the end", async ({ page }) => {
    test.slow();
    const id = "lap-delta";
    await live(page, id);
    const back = page.locator(".hud [data-back]");
    for (const u of [0, 3.5, beatsOf(id).length]) {
      await at(page, u);
      await expect(back).toBeInViewport({ ratio: 1 });
      const box = (await back.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(await back.evaluate((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })).toBe(true);
    }
    await expect(back).toHaveAccessibleName(lap.page.back);
    const last = page.locator(".panel.is-next [data-back]");
    await expect(last).toBeInViewport({ ratio: 1 });
    await last.click();
    await expect(page).toHaveURL(new RegExp(`/#${id}$`));
    await live(page, id);
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(new RegExp(`/#${id}$`));
  });

  test("the header's controls all fit, on the narrowest phone too", async ({ page }) => {
    for (const width of [320, 375, 768]) {
      await page.setViewportSize({ width, height: 700 });
      await live(page, "resume-analyzer");
      const out = await page.locator(".hud a:not(.skip):visible, .hud button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.left < 0 || r.right > innerWidth).length);
      expect(out, `${width} px`).toBe(0);
      const boxes = await page.locator(".hud a:not(.skip):visible, .hud button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]));
      for (let i = 1; i < boxes.length; i++) expect(boxes[i][0], `${width} px, control ${i + 1}`).toBeGreaterThanOrEqual(boxes[i - 1][1]);
    }
  });

  test("Escape in the checker's box only leaves the box", async ({ page }) => {
    await live(page, "scam-detection");
    await at(page, kind("scam-detection", "try") + 0.5);
    const input = page.locator("[data-checker] textarea");
    await expect(input).toBeEnabled();
    await input.fill("hello");
    await input.press("Escape");
    await expect(input).not.toBeFocused();
    await expect(page).toHaveURL(/scam-detection\.html/);
    await expect(input).toHaveValue("hello");
  });

  test("the keyboard reaches everything, and brings it on screen", async ({ page }) => {
    test.slow();
    await live(page, "f1-simulator");
    const links = page.locator(".panel a");
    for (let i = 0; i < (await links.count()); i++) {
      await page.keyboard.press("Tab");
      await links.nth(i).focus();
      await expect(links.nth(i)).toBeInViewport({ ratio: 0.99 });
      await expect(page.locator(".panel[data-on]").locator(":focus")).toHaveCount(1);
    }
  });

  test("a message can be tried on the scam detector's page", async ({ page }) => {
    await live(page, "scam-detection");
    await at(page, kind("scam-detection", "try") + 0.5);
    const input = page.locator("[data-checker] textarea");
    await expect(input).toBeEnabled();
    await page.locator("[data-checker] button", { hasText: /sample/i }).click();
    await expect(page.locator("[data-checker]")).toContainText("100");
  });

  test("passes axe, at its name, its figures and its limits", async ({ page }) => {
    test.slow();
    for (const id of ["lap-delta", "scam-detection", "resume-analyzer"]) {
      await live(page, id);
      for (const k of ["name", "found", "limits"]) {
        await at(page, kind(id, k) + (k === "name" ? 0 : 0.55));
        expect(await axe(page), `${id}, ${k}`).toEqual([]);
      }
    }
  });
});

test.describe("a project's page, read from top to bottom", () => {
  const all = async (page: Page, id: string) => {
    for (const s of details[id].steps) await expect(page.getByRole("heading", { name: s.title })).toBeVisible();
    await expect(page.getByRole("heading", { name: found[id].title })).toBeVisible();
    await expect(page.locator(".still").first()).toBeVisible();
    await expect(page.locator(`a[href="mailto:${site.email}"]`)).toBeVisible();
    await expect(page.locator("#gl")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  };

  test("with reduced motion, and it passes axe", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    for (const { id } of PROJECTS) {
      await page.goto(`/${id}.html`, { waitUntil: "networkidle" });
      await all(page, id);
      expect(await axe(page), id).toEqual([]);
    }
    await ctx.close();
  });

  test("without JavaScript, on a narrow phone", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 640 } });
    const page = await ctx.newPage();
    for (const { id } of PROJECTS) {
      await page.goto(`/${id}.html`);
      await all(page, id);
    }
    await expect(page.locator(".hud").getByRole("link", { name: lap.page.back })).toBeVisible();
    await ctx.close();
  });

  test("without WebGL2, and when its script never comes", async ({ page }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, type: string, ...rest: unknown[]) => unknown;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type === "webgl2" ? null : real.call(this, type, ...rest);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto("/lap-delta.html");
    await all(page, "lap-delta");
    await page.route("**/assets/*.js", (r) => r.abort());
    await page.goto("/lap-delta.html?force3d");
    await expect(page.locator("html")).not.toHaveAttribute("data-live", { timeout: 12_000 });
    await all(page, "lap-delta");
  });
});
