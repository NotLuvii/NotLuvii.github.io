import { existsSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { checkerCopy, pit } from "../src/content";
import { axe } from "./helpers";
import { atRest, revealed, running, SMALL, toChecker, toMiddle } from "./lap-helpers";

/* Phase 6: sound. Off until the visitor chooses it (spec 5.1, 5.7). */

const LAP = "/?force3d&q=min&still";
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

  test("the card comes after the loader", async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await page.route("**/asphalt_track-color.ktx2", async (r) => {
      await gate;
      await r.continue();
    });
    await page.goto(LAP);
    await running(page);
    // Read together: while the scene is still loading, the card isn't there.
    expect(await page.evaluate(() => ({ scene: document.documentElement.dataset.scene, hidden: document.querySelector<HTMLElement>("[data-entry]")!.hidden }))).toEqual({ scene: "loading", hidden: true });
    release();
    await expect(page.locator("html[data-scene=ready]")).toHaveCount(1, { timeout: 20_000 });
    await expect(page.locator("[data-entry]")).toBeVisible();
  });

  test("Enter without sound hides the card and is remembered", async ({ page }) => {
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
    test.slow(); // the lap loads twice, and its camera settles twice, in software
    await page.goto(LAP);
    await running(page);
    await expect(page.locator("[data-entry]")).toBeVisible();
    await toMiddle(page, "f1-simulator");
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
      await expect(page.locator("[data-entry]")).toBeVisible({ timeout: 15_000 });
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
  test("Enter with sound plays, started in the visitor's click", async ({ page }) => {
    await watchGesture(page);
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    const calls = await page.evaluate(() => (window as unknown as { __ctxCalls: [string, string | null][] }).__ctxCalls);
    expect(calls.find((c) => c[0] === "new")).toEqual(["new", "click"]);
    expect(calls.find((c) => c[0] === "resume")).toEqual(["resume", "click"]);
    await expect.poll(async () => (await sound(page)).level, { timeout: 15_000 }).toBeGreaterThan(1e-4);
    expect((await sound(page)).peak).toBeLessThan(1);
    expect(await stored(page)).toBe("on");
  });

  test("the toggle stops and restarts the sound", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    await page.locator("[data-sound]").click();
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("suspended");
    expect((await sound(page)).level).toBe(0);
    await page.locator("[data-sound]").click();
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
    await expect.poll(async () => (await sound(page)).level, { timeout: 15_000 }).toBeGreaterThan(1e-4);
  });

  test("a returning visitor's sound waits for their first click", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    // In a tab of its own: another visit.
    const again = await page.context().newPage();
    await again.goto(LAP);
    await running(again);
    await expect(again.locator("[data-entry]")).toBeHidden();
    await expect(again.locator("[data-sound]")).toHaveAttribute("aria-pressed", "true");
    expect((await sound(again)).state).toBe("none");
    const v = again.viewportSize()!;
    await again.mouse.click(v.width / 2, v.height / 2);
    await expect.poll(async () => (await sound(again)).state, { timeout: 15_000 }).toBe("running");
  });

  test("from one page straight to the next sound goes on, and by the next press where the browser holds it", async ({ page }, info) => {
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    // By a link, as a visitor goes: the browser lets a page play that something pressed on the last one led to.
    const follow = (to: string) => page.evaluate((to) => { document.body.insertAdjacentHTML("beforeend", `<a id="go" href="${to}" style="position:fixed;inset:0;z-index:999">go</a>`); }, to).then(() => page.locator("#go").click());
    await follow("/lap-delta.html?force3d&still&q=min");
    await expect(page).toHaveURL(/lap-delta/);
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "true");
    await follow(LAP);
    await expect(page).not.toHaveURL(/lap-delta/);
    await running(page);
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "true");
    // The phone's browser holds sound back until something is pressed on the page itself.
    if (info.project.name === "phone") await page.mouse.click(200, 300);
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
  });

  test("turned off on one page, sound stays off on the next", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    await page.locator("[data-sound]").click();
    await page.goto("/lap-delta.html?force3d&still&q=min");
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "false");
    await page.goto(LAP);
    await running(page);
    expect((await sound(page)).state).toBe("none");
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
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("suspended");
    await show("visible");
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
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
  "f1-simulator": { cutoff: 1500, chord: [41, 48, 57, 64] },
  "lap-delta": { cutoff: 800, chord: [38, 45, 53, 60] },
  "vehicle-counter": { cutoff: 550, chord: [36, 43, 52, 59] },
  "pit-lane": { cutoff: 1200, chord: [43, 50, 59, 66] },
  paddock: { cutoff: 2000, chord: [40, 47, 55, 62] },
  contact: { cutoff: 5000, chord: [45, 52, 61, 64] },
};

/** Whether Luvneet's song plays in place of the music made here: then there is no chord, and it stays muffled. */
const SONG = existsSync("src/lap/sound/files/music.mp3");
const SONG_TOP = 1400;
const restsAt = (id: string) => (SONG ? Math.min(SONG_TOP, MOODS[id].cutoff) : MOODS[id].cutoff);

/** Scrolls to a chapter's middle and waits until the lap has come to rest there. (`atRest` alone can pass
    before the lap has seen the new scroll position, while its old target still equals where it is.) */
const arrive = async (page: Page, id: string) => {
  const before = await page.evaluate(() => window.__lap!.target);
  await toMiddle(page, id);
  await expect.poll(() => page.evaluate(() => window.__lap!.target), { timeout: 15_000 }).not.toBe(before);
  await atRest(page);
};

test.describe("the music follows the lap", () => {
  test.use({ viewport: SMALL });
  test("the filter is the chapter's at rest", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    for (const id of ["grid", "f1-simulator", "vehicle-counter", "contact"]) {
      await arrive(page, id);
      const want = MOODS[id];
      await expect
        .poll(async () => Math.abs((await sound(page)).cutoff / restsAt(id) - 1), { timeout: 15_000, message: `${id} cutoff` })
        .toBeLessThan(0.05);
      expect((await sound(page)).chord, `${id} chord`).toEqual(SONG ? [] : want.chord);
    }
  });

  test("scrolling fast opens the filter", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    await arrive(page, "lap-delta");
    await expect.poll(async () => (await sound(page)).cutoff, { timeout: 15_000 }).toBeLessThan(800 * 1.05);
    const v = page.viewportSize()!;
    await page.mouse.move(v.width / 2, v.height / 2);
    let most = 0;
    for (let i = 0; i < 25; i++) {
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(40);
      most = Math.max(most, (await sound(page)).cutoff);
    }
    expect(most).toBeGreaterThan(1.5 * 800);
    if (SONG) expect(most).toBeLessThanOrEqual(1.01 * SONG_TOP);
    // Back in Sector 2 and at rest, the filter closes to the chapter's own again.
    await arrive(page, "lap-delta");
    await expect.poll(async () => Math.abs((await sound(page)).cutoff / 800 - 1), { timeout: 15_000 }).toBeLessThan(0.05);
  });
});

/** Drives the lap from where it is to the finish, `step` of a screen at a time every 120 ms, then waits
    until it has come to rest there. */
const driveToFinish = async (page: Page, step: number) => {
  for (;;) {
    const done = await page.evaluate((step) => {
      scrollBy(0, innerHeight * step);
      return scrollY >= document.documentElement.scrollHeight - innerHeight - 1;
    }, step);
    if (done) break;
    await page.waitForTimeout(120);
  }
  await expect.poll(() => page.evaluate(() => window.__lap!.target), { timeout: 15_000 }).toBe(1);
  await atRest(page);
};
/** The moments and interface sounds heard so far, by name, read once the switch's readings catch up. */
const cues = async (page: Page) => {
  await page.waitForTimeout(250);
  return (await sound(page)).cues;
};

test.describe("the lap's moments", () => {
  test.use({ viewport: SMALL });
  test("a steady lap forward sounds each moment once", async ({ page }) => {
    test.setTimeout(300_000);
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    await driveToFinish(page, 1 / 8);
    // With time held still a lamp may light with the next, so at least one sounds (each by itself: tests/lap-sound-cues.test.ts).
    const { light, ...rest } = await cues(page);
    // The car comes down twice: into the first sector, and from its leap into the pit lane.
    expect(rest).toEqual({ sector: 6, verdict: 1, garage: pit.length, finish: 1, launch: 1, drop: 2 });
    expect(light).toBeGreaterThanOrEqual(1);
    expect(light).toBeLessThanOrEqual(5);
    expect((await sound(page)).peakMax).toBeLessThan(1);
  });

  test("a link straight to a chapter doesn't replay the lap", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("lap-sound", "on"));
    await page.goto(`${LAP}#paddock`);
    await running(page);
    await atRest(page);
    const v = page.viewportSize()!;
    await page.mouse.click(v.width / 2, v.height / 2);
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
    await page.waitForTimeout(1000);
    const heard = await cues(page);
    expect(Object.entries(heard).filter(([, n]) => n > 0)).toEqual([]);
  });

  test("a map link across the lap is one whoosh and the arrival", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    const before = await cues(page);
    const from = await page.evaluate(() => window.__lap!.target);
    await page.locator('.map a[data-stop-link="6"]').click();
    await expect.poll(() => page.evaluate(() => window.__lap!.target), { timeout: 15_000 }).not.toBe(from);
    await atRest(page);
    expect(await page.evaluate(() => window.__lap!.chapter)).toBe(6);
    const after = await cues(page);
    expect((after.sector ?? 0) - (before.sector ?? 0)).toBe(1);
    expect((after.finish ?? 0) - (before.finish ?? 0)).toBe(1);
    expect([after.verdict ?? 0, after.garage ?? 0]).toEqual([0, 0]);
  });

  test("the one-shot voices are let go", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    await driveToFinish(page, 1 / 2);
    expect(Object.values(await cues(page)).reduce((a, n) => a + n, 0)).toBeGreaterThan(5);
    await expect.poll(async () => (await sound(page)).voices, { timeout: 4_000 }).toBe(0);
  });

  test("sheets and buttons click, quietly", async ({ page }) => {
    await page.goto(`${LAP}&chapter=pit-lane`);
    await toChecker(page);
    await page.locator("[data-sound]").click();
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
    await page.getByRole("button", { name: checkerCopy.title }).click();
    await expect(page.locator("dialog#try[open]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog#try[open]")).toHaveCount(0);
    // The readings follow the lap's frames, however far apart those are.
    for (const cue of ["ui-click", "ui-open", "ui-close"]) await expect.poll(async () => (await cues(page))[cue] ?? 0, { message: cue }).toBeGreaterThanOrEqual(1);
  });
});

/** Keeps every AudioContext the page makes in window.__ctxs, so a test can read their real states. */
const keepContexts = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __ctxs: AudioContext[]; AudioContext: typeof AudioContext };
    w.__ctxs = [];
    const Real = w.AudioContext;
    w.AudioContext = class extends Real {
      constructor(o?: AudioContextOptions) {
        super(o);
        w.__ctxs.push(this);
      }
    };
  });
const contextsRunning = (page: Page) => page.evaluate(() => (window as unknown as { __ctxs: AudioContext[] }).__ctxs.filter((c) => c.state === "running").length);
const hide = (page: Page, state: "hidden" | "visible") =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => state === "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
const slowChunk = (page: Page) =>
  page.route(SOUND_CHUNK, async (r) => {
    await new Promise((f) => setTimeout(f, 1500));
    await r.continue();
  });

test.describe("sound that keeps its word", () => {
  // Chromium lets sound start only after the visitor's own gesture, as phones and Safari do. Every
  // Playwright locator and evaluate counts as one, so until the visitor's input these tests touch the
  // page only through console messages: an init script reports the lap running and a context running.
  const watchQuietly = (page: Page) =>
    page.addInitScript(() => {
      localStorage.setItem("lap-sound", "on");
      // (Init scripts run before the document exists: poll for the lap's mark.)
      const lap = setInterval(() => {
        if (document.documentElement?.dataset.lap !== "running") return;
        clearInterval(lap);
        console.log("lap:running");
      }, 50);
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor(o?: AudioContextOptions) {
          super(o);
          this.addEventListener("statechange", () => console.log(`ctx:${this.state}`));
        }
      };
    });
  const said = (page: Page, text: string, timeout: number) => page.waitForEvent("console", { predicate: (m) => m.text() === text, timeout });

  test("a returning visitor's sound starts at their first real key, even after a Shift", async ({ page }) => {
    await watchQuietly(page);
    const lap = said(page, "lap:running", 20_000);
    await page.goto(LAP);
    await lap;
    const playing = said(page, "ctx:running", 10_000);
    await page.keyboard.press("Shift");
    await page.waitForTimeout(500);
    await page.keyboard.press("Tab");
    await playing;
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
  });

  test("a returning visitor's sound starts at their first tap", async ({ page }, info) => {
    test.skip(!info.project.use.hasTouch, "a touch screen");
    await watchQuietly(page);
    const lap = said(page, "lap:running", 20_000);
    await page.goto(LAP);
    await lap;
    const playing = said(page, "ctx:running", 10_000);
    const v = page.viewportSize()!;
    await page.touchscreen.tap(v.width / 2, v.height / 2);
    await playing;
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
  });

  test("on then off at once stays off, however slowly the sound starts", async ({ page }) => {
    test.slow();
    await keepContexts(page);
    await page.addInitScript(() => {
      const real = AudioContext.prototype.resume;
      AudioContext.prototype.resume = function (this: AudioContext) {
        return new Promise<void>((done) => setTimeout(() => real.call(this).then(done, done), 500));
      };
    });
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    const toggle = page.locator("[data-sound]");
    await toggle.click();
    await page.waitForTimeout(1000);
    await toggle.click();
    await toggle.click();
    await page.waitForTimeout(2000);
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(await contextsRunning(page)).toBe(0);
    expect((await sound(page)).level).toBe(0);
  });

  test("off while the sound downloads stays off", async ({ page }) => {
    await keepContexts(page);
    await slowChunk(page);
    await page.goto(LAP);
    await running(page);
    const toggle = page.locator("[data-sound]");
    await toggle.click();
    await toggle.click();
    await page.waitForTimeout(3000);
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(await contextsRunning(page)).toBe(0);
    expect((await sound(page)).state).not.toBe("running");
  });

  test("a tab hidden while the sound downloads stays quiet until it's back", async ({ page }) => {
    await keepContexts(page);
    await slowChunk(page);
    await page.goto(LAP);
    await running(page);
    await page.locator("[data-enter=on]").click();
    await hide(page, "hidden");
    await page.waitForTimeout(3000);
    expect(await contextsRunning(page)).toBe(0);
    await hide(page, "visible");
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("running");
  });

  test("turning sound off stops its clock", async ({ page }) => {
    test.skip(existsSync("src/lap/sound/files/music.mp3"), "the song keeps its own time");
    await page.addInitScript(() => {
      const w = window as unknown as { __workers: number; Worker: typeof Worker };
      w.__workers = 0;
      const Real = w.Worker;
      w.Worker = class extends Real {
        // Only the sound's own workers count (the lap's texture loaders keep theirs).
        private readonly mine = /\/assets\/sound-/.test(new Error().stack ?? "");
        constructor(url: string | URL, o?: WorkerOptions) {
          super(url, o);
          if (this.mine) w.__workers++;
        }
        override terminate() {
          if (this.mine) w.__workers--;
          super.terminate();
        }
      };
    });
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    const workers = () => page.evaluate(() => (window as unknown as { __workers: number }).__workers);
    expect(await workers()).toBeGreaterThan(0);
    await page.locator("[data-sound]").click();
    await expect.poll(workers, { timeout: 15_000 }).toBe(0);
  });

  test("a fault in the sound never stops the lap", async ({ page }) => {
    test.slow();
    await page.setViewportSize(SMALL);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      const w = window as unknown as { __breakAudio: boolean };
      w.__breakAudio = false;
      const real = AudioParam.prototype.setTargetAtTime;
      AudioParam.prototype.setTargetAtTime = function (this: AudioParam, ...a: Parameters<AudioParam["setTargetAtTime"]>) {
        if (w.__breakAudio) throw new TypeError("a test's fault");
        return real.apply(this, a);
      };
    });
    await page.goto(LAP);
    await running(page);
    await startSound(page);
    await page.evaluate(() => ((window as unknown as { __breakAudio: boolean }).__breakAudio = true));
    const before = await page.evaluate(() => window.__lap!.target);
    await toMiddle(page, "f1-simulator");
    await expect.poll(() => page.evaluate(() => window.__lap!.target), { timeout: 15_000 }).not.toBe(before);
    await atRest(page);
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("failed");
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "false");
    expect(errors).toEqual([]);
  });

  test("a browser without Web Audio still chooses, and says so", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      delete (window as unknown as { AudioContext?: unknown }).AudioContext;
      delete (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext;
    });
    await page.goto(LAP);
    await running(page);
    await page.locator("[data-enter=on]").click();
    await expect.poll(async () => (await sound(page)).state, { timeout: 15_000 }).toBe("failed");
    await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("[data-entry]")).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("choosing on the card by keyboard leaves focus on the toggle", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    // The card comes after the loader; until then there's nothing to focus.
    await expect(page.locator("[data-entry]")).toBeVisible({ timeout: 20_000 });
    await page.locator("[data-enter=off]").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-entry]")).toBeHidden({ timeout: 15_000 });
    await expect(page.locator("[data-sound]")).toBeFocused();
  });
});

