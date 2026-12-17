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
/** The sound's debug state, as the page reports it. */
const sound = (page: Page) => page.evaluate(() => window.__lap!.sound);
/** Records, for each AudioContext made and each resume() called, the event being handled at the time
    (window.event is set only while a listener runs): the browser lets a context start only there. */
const watchGesture = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __ctxCalls: [string, string | null][]; AudioContext: typeof AudioContext; event?: Event };
    w.__ctxCalls = [];
    const Real = w.AudioContext;
    const resume = Real.prototype.resume;
    Real.prototype.resume = function (this: AudioContext) {
      w.__ctxCalls.push(["resume", w.event?.type ?? null]);
      return resume.call(this);
    };
    w.AudioContext = class extends Real {
      constructor(o?: AudioContextOptions) {
        super(o);
        w.__ctxCalls.push(["new", w.event?.type ?? null]);
      }
    };
  });
/** Starts sound from the grid's card and waits until it plays. */
const startSound = async (page: Page) => {
  await page.locator("[data-enter=on]").click();
  await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
};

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

test.describe("the sound itself", () => {
  test("Start with sound plays, started in the visitor's click", async ({ page }) => {
    await watchGesture(page);
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    const calls = await page.evaluate(() => (window as unknown as { __ctxCalls: [string, string | null][] }).__ctxCalls);
    expect(calls.find((c) => c[0] === "new")).toEqual(["new", "click"]);
    expect(calls.find((c) => c[0] === "resume")).toEqual(["resume", "click"]);
    await expect.poll(async () => (await sound(page)).level, { timeout: 5_000 }).toBeGreaterThan(1e-4);
    expect((await sound(page)).peak).toBeLessThan(1);
    expect(await stored(page)).toBe("on");
  });

  test("the toggle stops and restarts the sound", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    await page.locator("[data-sound]").click();
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => (await sound(page)).state, { timeout: 2_000 }).toBe("suspended");
    expect((await sound(page)).level).toBe(0);
    await page.locator("[data-sound]").click();
    await expect.poll(async () => (await sound(page)).state, { timeout: 5_000 }).toBe("running");
    await expect.poll(async () => (await sound(page)).level, { timeout: 5_000 }).toBeGreaterThan(1e-4);
  });

  test("a returning visitor's sound waits for their first click", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    await page.reload();
    await running(page);
    await expect(page.locator("[data-entry]")).toBeHidden();
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "true");
    expect((await sound(page)).state).toBe("none");
    const v = page.viewportSize()!;
    await page.mouse.click(v.width / 2, v.height / 2);
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
  });

  test("rapid toggling ends in the last state, with one context and one set of music", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    const toggle = page.locator("[data-sound]");
    for (let i = 0; i < 5; i++) await toggle.click({ delay: 0 });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
    await page.waitForTimeout(1000);
    const s = await sound(page);
    expect([s.state, s.contexts, s.pads]).toEqual(["running", 1, 1]);
  });

  test("a background tab goes quiet, and comes back", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    const show = (state: "hidden" | "visible") =>
      page.evaluate((state) => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
        Object.defineProperty(document, "hidden", { configurable: true, get: () => state === "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
    await show("hidden");
    await expect.poll(async () => (await sound(page)).state, { timeout: 2_000 }).toBe("suspended");
    await show("visible");
    await expect.poll(async () => (await sound(page)).state, { timeout: 5_000 }).toBe("running");
  });

  test("a failed download leaves the page working, muted", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(SOUND_CHUNK, (r) => r.abort());
    await page.goto(LAP);
    await running(page);
    await page.locator("[data-enter=on]").click();
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("failed");
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("[data-entry]")).toBeHidden();
    const before = await page.evaluate(() => window.__lap!.frames);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => page.evaluate(() => window.__lap!.frames), { timeout: 10_000 }).toBeGreaterThan(before);
    expect(errors).toEqual([]);
  });

  test("blocked storage still plays for the visit", async ({ page }) => {
    await blockStorage(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    expect(errors).toEqual([]);
  });
});


/** The music's mood per chapter, copied from src/lap/sound/mix.ts so that a change there fails here too. */
const MOODS: Record<string, { cutoff: number; chord: number[] }> = {
  grid: { cutoff: 900, chord: [45, 52, 60, 64] },
  "scam-detection": { cutoff: 1500, chord: [41, 48, 57, 64] },
  "resume-analyzer": { cutoff: 800, chord: [38, 45, 53, 60] },
  "vehicle-counter": { cutoff: 550, chord: [36, 43, 52, 59] },
  "pit-lane": { cutoff: 1200, chord: [43, 50, 59, 66] },
  paddock: { cutoff: 2000, chord: [40, 47, 55, 62] },
  contact: { cutoff: 5000, chord: [45, 52, 61, 64] },
};

/** Scrolls to a chapter's middle and waits until the lap has come to rest there. (`atRest` alone can pass
    before the lap has seen the new scroll position, while its old target still equals where it is.) */
const arrive = async (page: Page, id: string) => {
  const before = await page.evaluate(() => window.__lap!.target);
  await toMiddle(page, id);
  await expect.poll(() => page.evaluate(() => window.__lap!.target), { timeout: 5_000 }).not.toBe(before);
  await atRest(page);
};

test.describe("the music follows the lap", () => {
  test("the filter is the chapter's at rest", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    for (const id of ["grid", "scam-detection", "vehicle-counter", "contact"]) {
      await arrive(page, id);
      const want = MOODS[id];
      await expect
        .poll(async () => Math.abs((await sound(page)).cutoff / want.cutoff - 1), { timeout: 3_000, message: `${id} cutoff` })
        .toBeLessThan(0.05);
      expect((await sound(page)).chord, `${id} chord`).toEqual(want.chord);
    }
  });

  test("scrolling fast opens the filter", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    await arrive(page, "resume-analyzer");
    await expect.poll(async () => (await sound(page)).cutoff, { timeout: 3_000 }).toBeLessThan(800 * 1.05);
    const v = page.viewportSize()!;
    await page.mouse.move(v.width / 2, v.height / 2);
    let most = 0;
    for (let i = 0; i < 25; i++) {
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(40);
      most = Math.max(most, (await sound(page)).cutoff);
    }
    expect(most).toBeGreaterThan(1.5 * 800);
    // Back in Sector 2 and at rest, the filter closes to the chapter's own again.
    await arrive(page, "resume-analyzer");
    await expect.poll(async () => Math.abs((await sound(page)).cutoff / 800 - 1), { timeout: 3_000 }).toBeLessThan(0.05);
  });
});
