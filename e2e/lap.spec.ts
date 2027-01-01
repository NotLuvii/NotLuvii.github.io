import { expect, test, type Page } from "@playwright/test";
import { chapters, checkerCopy, lap, pit, site } from "../src/content";
import { chapterAt, globalT } from "../src/lap/chapters";
import { frameAt, pitRead, READING, screenFrame, type ToolStop } from "../src/lap/screens";
import { towerRows } from "../src/lap/set/tower";
import type { Form } from "../src/sequence";
import { axe } from "./helpers";
import { atRest, canvasSpread, canvasStats, goTo, lapState, PANELS, revealed, running, settled, SMALL, smaller, STUDIOS, toChecker } from "./lap-helpers";
import { GO_AT, LIGHTS_AT, STEP } from "../src/lap/set/launch";

/** The lap, with the WebGL checks skipped so it can be tested on browsers with software GL. */
/* force3d: the test browsers draw WebGL in software, and one without float colour buffers would be sent to
   the basic page by the gate. q=min: these tests check scrolling, the camera and the page, not image
   quality, and software rendering at the lightest tier is about 2.5× cheaper than the low one, which keeps the
   damped camera's timing real when every worker is drawing at once. still: time stands still, so frames
   compare exactly and the software renderer isn't kept busy at rest; the tests of the lap's life at rest
   open LIVE. */
const LAP = "/?force3d&q=min&still";
const LIVE = "/?force3d&q=min";
/** Each stop's recording. */
const RECORDING: Record<ToolStop, string> = { "f1-simulator": "f1", "lap-delta": "delta", "vehicle-counter": "traffic", "pit-lane": "pit" };
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 700;

/** Scrolls to a point `local` of the way through a chapter's share of the page. */
const toLocal = (page: Page, id: string, local: number) =>
  page.evaluate(
    ([id, local]) => {
      const tops = [...document.querySelectorAll<HTMLElement>("#track > section.stop")].map((s) => ({ id: s.id, top: s.getBoundingClientRect().top + scrollY }));
      const i = tops.findIndex((s) => s.id === id);
      const end = i + 1 < tops.length ? tops[i + 1].top : document.documentElement.scrollHeight - innerHeight;
      scrollTo({ top: tops[i].top + (local as number) * (end - tops[i].top), behavior: "instant" });
    },
    [id, local] as const,
  );
/** A screen's state, once the screens' chunk is in. */
const screen = (page: Page, stop: ToolStop) => page.evaluate((stop) => window.__lap!.screens()?.[stop] ?? null, stop);
const screensIn = (page: Page) => expect.poll(() => page.evaluate(() => window.__lap!.screens() !== null), { timeout: 90_000 }).toBe(true);

/** The focused control: on screen, and clear of the HUD and the map. Both let the pointer through, so
    elementFromPoint can't see them: this checks by geometry. On phones the map is a solid bar, so its
    whole box counts; elsewhere only its outline and its links do. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const b = el.getBoundingClientRect();
    const hits = (r: DOMRect) => r.width > 0 && r.height > 0 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
    const hud = document.querySelector<HTMLElement>(".hud")!;
    const map = document.querySelector<HTMLElement>(".map")!;
    const solid = getComputedStyle(map).backgroundColor !== "rgba(0, 0, 0, 0)";
    const marks = solid ? [map.getBoundingClientRect()] : [...map.querySelectorAll("svg, a")].map((n) => n.getBoundingClientRect());
    const covered = (!hud.contains(el) && hits(hud.getBoundingClientRect())) || (!map.contains(el) && marks.some(hits));
    return {
      label: `${el.tagName} ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 50)}`,
      href: el.getAttribute("href"),
      ok: b.top >= 0 && b.bottom <= innerHeight && !covered,
      where: `top ${Math.round(b.top)}, bottom ${Math.round(b.bottom)} of ${innerHeight}${covered ? ", covered" : ""}`,
    };
  });

/** Presses Tab (or Shift+Tab) until `last` is focused, checking every control on the way. */
async function tabThrough(page: Page, key: "Tab" | "Shift+Tab", last: (label: string, href: string | null) => boolean) {
  const seen: string[] = [];
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press(key);
    const r = await focused(page);
    if (!r) continue;
    await expect.poll(async () => {
      const now = await focused(page);
      return now?.ok ? "ok" : `${now?.label}: ${now?.where}`;
    }, { timeout: 15_000 }).toBe("ok");
    seen.push(r.label);
    if (last(r.label, r.href)) return seen;
  }
  throw new Error(`never reached the end: ${seen.join(" | ")}`);
}

test.describe("the gate", () => {
  test("reduced motion goes to the basic page, keeping the place", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/#lap-delta");
    await expect(page).toHaveURL(/\/basic\.html#lap-delta$/);
    await ctx.close();
  });

  test("with everything it needs, the lap stays: nothing below is sent away for another reason", async ({ page }) => {
    await page.goto("/#paddock");
    const able = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      return !!gl && !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    });
    test.skip(!able, "this browser lacks what the lap needs, so the gate is right to send it away");
    await running(page);
    await expect(page).toHaveURL(/\/#paddock$/);
  });

  test("no WebGL2 goes to the basic page, keeping the place", async ({ page }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, type: string, ...rest: unknown[]) => unknown;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type === "webgl2" ? null : real.call(this, type, ...rest);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto("/#paddock");
    await expect(page).toHaveURL(/\/basic\.html#paddock$/);
    await expect(page.locator("h1")).toBeVisible();
  });

  test("no float render targets go to the basic page", async ({ page }) => {
    await page.addInitScript(() => {
      const real = WebGL2RenderingContext.prototype.getExtension as (this: WebGL2RenderingContext, name: string) => unknown;
      WebGL2RenderingContext.prototype.getExtension = function (this: WebGL2RenderingContext, name: string) {
        return /^EXT_color_buffer_(half_)?float$/.test(name) ? null : real.call(this, name);
      } as typeof WebGL2RenderingContext.prototype.getExtension;
    });
    await page.goto("/");
    await expect(page).toHaveURL(/\/basic\.html$/);
  });

  test("a renderer that can't start goes to the basic page, keeping the place", async ({ page }) => {
    // Past the gate, the lap's own canvas gives no context.
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, type: string, ...rest: unknown[]) => unknown;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        if (type === "webgl2" && this.id === "gl") throw new Error("no context for the lap");
        return real.call(this, type, ...rest);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto("/?force3d#f1-simulator");
    await expect(page).toHaveURL(/\/basic\.html#f1-simulator$/);
    await expect(page.locator("h1")).toBeVisible();
  });

  test("force3d never overrides reduced motion", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/?force3d");
    await expect(page).toHaveURL(/\/basic\.html$/);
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
    await revealed(page);
    expect(await axe(page)).toEqual([]);
  });

  test("a deep link lands where the car has stopped, and its first panel stands in full", async ({ page }) => {
    test.slow();
    // Each chapter, and the two addresses that are a chapter's first panel.
    const links = [...lap.stops.slice(1).map(({ id }) => [id, id]), [pit[0].id, "pit-lane"], ["experience", "paddock"]];
    for (const [id, stop] of links) {
      await page.goto("about:blank");
      await page.goto(`${LAP}#${id}`);
      await running(page);
      expect((await lapState(page)).chapter, id).toBe(lap.stops.findIndex((s) => s.id === stop));
      expect(await page.evaluate((id) => getComputedStyle(document.querySelector(`#${id} .panel`)!).opacity, id), id).toBe("1");
      expect(await page.evaluate(() => window.__lap!.look().flood), id).toBe(0);
    }
  });

  test("no sideways scrolling", async ({ page }) => {
    await page.goto(LAP);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("the scam checker works on the lap, as the tool does", async ({ page }) => {
    await page.goto(`${LAP}&chapter=pit-lane`);
    await toChecker(page);
    await page.getByRole("button", { name: checkerCopy.title }).click();
    const card = page.locator("dialog#try[open] [data-checker]");
    await card.getByRole("button", { name: checkerCopy.sample }).click();
    await expect(card.locator("[data-try-score]")).toHaveText("100");
    await expect(card).toContainText(checkerCopy.levels.high.name);
  });

  test("while the checker is open, the camera holds", async ({ page }) => {
    await page.goto(`${LAP}&chapter=pit-lane`);
    await toChecker(page);
    await page.getByRole("button", { name: checkerCopy.title }).click();
    const input = page.locator("dialog#try[open] textarea");
    await expect(input).toBeEnabled();
    const before = await page.evaluate(() => ({ y: scrollY, target: window.__lap!.target }));
    await input.fill("Click here to verify your account");
    await page.mouse.move(10, 300);
    await page.mouse.wheel(0, 2000);
    await input.press("PageDown");
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => ({ y: scrollY, target: window.__lap!.target }))).toEqual(before);
    await revealed(page);
    expect(await axe(page)).toEqual([]);
  });

  test("the checker's code loads when its sheet first opens", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => asked.push(r.url()));
    const checkerCode = () => asked.filter((u) => /\/assets\/[^/]*checker[^/]*\.js/.test(u));
    await page.goto(`${LAP}&chapter=pit-lane`);
    await toChecker(page);
    await page.waitForTimeout(1000);
    expect(checkerCode()).toEqual([]);
    await page.getByRole("button", { name: checkerCopy.title }).click();
    await expect.poll(() => checkerCode().length).toBeGreaterThan(0);
    await expect(page.locator("dialog#try[open] textarea")).toBeEnabled();
  });

  test("Tab reaches every control in reading order, each on screen and clear of the HUD and the map", async ({ page }) => {
    test.slow(); // every control, each scrolled to and drawn by the software renderer
    await page.goto(LAP, { waitUntil: "networkidle" });
    const seen = await tabThrough(page, "Tab", (label, href) => href === "#grid" && label.endsWith(lap.again));
    // The way out comes first.
    expect(seen[0]).toContain(lap.skip);
  });

  test("Shift+Tab goes back through every control, each on screen and clear of the HUD and the map", async ({ page }) => {
    test.slow(); // every control, each scrolled to and drawn by the software renderer
    await page.goto(LAP, { waitUntil: "networkidle" });
    await page.locator('a[href="#grid"]', { hasText: lap.again }).focus();
    await tabThrough(page, "Shift+Tab", (label) => label.includes(lap.skip));
  });

  test("on a landscape phone, Tab keeps every control on screen and clear of the HUD and the map", async ({ page }) => {
    test.skip(isPhone(page), "sized here");
    test.slow(); // every control, each scrolled to and drawn by the software renderer
    await page.setViewportSize({ width: 915, height: 412 });
    await page.goto(LAP, { waitUntil: "networkidle" });
    await tabThrough(page, "Tab", (label, href) => href === "#grid" && label.endsWith(lap.again));
  });

  test("every panel's words fit between the header and the strip, on every size of screen", async ({ page }) => {
    test.skip(isPhone(page), "sized here");
    test.setTimeout(240_000);
    // The words are what counts here: the scene without its passes draws faster.
    await page.goto(`${LAP}&fx=none`);
    await running(page);
    for (const [width, height] of [[2560, 1440], [1366, 657], [1280, 590], [1024, 768], [820, 1180], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      for (const { stop, beat, t } of PANELS) {
        await goTo(page, t);
        const r = await page.evaluate(() => {
          const on = [...document.querySelectorAll<HTMLElement>(".panel[data-on]")];
          const words = on[0]?.querySelector(".words")!.getBoundingClientRect();
          const hud = document.querySelector(".hud")!.getBoundingClientRect().bottom;
          const strip = document.querySelector(".map")!.getBoundingClientRect().top;
          return { on: on.length, tall: on[0]?.hasAttribute("data-tall"), clear: !!words && words.top >= hud - 1 && words.bottom <= strip + 1, inside: !!words && words.left >= 0 && words.right <= innerWidth };
        });
        const where = `${width}×${height}, ${stop} ${beat + 1}`;
        expect(r.on, `${where}: one panel at a time`).toBe(1);
        expect(r.inside, `${where}: within the screen's sides`).toBe(true);
        // One too long for the screen rolls instead (tests/lap-panels.test.ts): only small phones may need it.
        if (width > 400) expect(r.tall, `${where}: whole on the screen`).toBe(false);
        if (!r.tall) expect(r.clear, `${where}: ${JSON.stringify(r)}`).toBe(true);
      }
    }
  });
});

test.describe("the running lap", () => {
  test("renders a frame that isn't a flat colour, with no errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => canvasSpread(page)).toBeGreaterThan(20);
    await page.evaluate(() => scrollTo(0, 4000));
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });

  test("the car and the asphalt arrive after the first frame, with no errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => ({ props: window.__lap!.props, surfaces: window.__lap!.surfaces })), { timeout: 90_000 }).toEqual({ props: "loaded", surfaces: "loaded" });
    expect(await page.evaluate(() => window.__lap!.set())).toMatchObject({ stop: "grid", car: true, open: 0 });
    // The new materials draw: a scroll's frames go by with no shader errors.
    const a = (await lapState(page)).frames;
    await page.evaluate(() => scrollBy(0, 800));
    await expect.poll(async () => (await lapState(page)).frames).toBeGreaterThan(a + 3);
    expect(errors).toEqual([]);
  });

  test("a car that can't load leaves its set standing, and the lap runs on", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/models/car*.glb", (r) => r.fulfill({ status: 404, body: "" }));
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.props), { timeout: 90_000 }).toBe("partial");
    expect(await page.evaluate(() => window.__lap!.set().car)).toBe(false);
    await expect.poll(() => canvasSpread(page)).toBeGreaterThan(20);
    // The paddock's skills, whose lines go to the car's parts, read without it.
    await goTo(page, PANELS.filter((p) => p.stop === "paddock").at(-1)!.t);
    await expect(page.locator(".skills")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("with the textures blocked, the lap keeps drawing", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/textures/**", (r) => r.abort());
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.surfaces), { timeout: 90_000 }).toBe("partial");
    const a = (await lapState(page)).frames;
    await page.evaluate(() => scrollBy(0, 800));
    await expect.poll(async () => (await lapState(page)).frames).toBeGreaterThan(a + 3);
    expect(errors).toEqual([]);
  });

  test("the car comes apart through the paddock and is whole again after it", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await settled(page);
    const open = () => page.evaluate(() => window.__lap!.set().open);
    const mine = PANELS.filter((p) => p.stop === "paddock");
    await goTo(page, mine[0].t);
    expect(await open()).toBeLessThan(0.05);
    await goTo(page, mine.at(-1)!.t);
    expect(await open()).toBe(1);
    await goTo(page, 1);
    expect(await open()).toBe(0);
  });

  test("the recordings play as their chapters pass", async ({ page, request }) => {
    test.setTimeout(480_000); // about a hundred frames each, a few for every one the software renderer draws
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${LAP}#f1-simulator`);
    await running(page);
    await settled(page);
    await screensIn(page);
    for (const stop of ["f1-simulator", "lap-delta", "pit-lane"] as const) {
      // The pit lane's, in its first project's share.
      const w = stop === "pit-lane" ? pitRead(0) : READING[stop];
      await toLocal(page, stop, (w[0] + w[1]) / 2);
      // Every frame in, and the camera at rest: then the frame shown is the one for where the camera is.
      await expect.poll(async () => { const s = await screen(page, stop); return s && s.loaded === s.frames && s.frames > 0; }, { timeout: 90_000 }).toBe(true);
      // The lap has read the new scroll (scrollTo returns before it does), and come to rest there: until it
      // has, its last rest (the previous tool's reading moment) passes for this one.
      const want = globalT(lap.stops.findIndex((s) => s.id === stop), (w[0] + w[1]) / 2);
      await expect
        .poll(() => page.evaluate((want) => Math.abs(window.__lap!.target - want) < 1e-3 && window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0, want), { timeout: 90_000 })
        .toBe(true);
      const { local } = chapterAt(await page.evaluate(() => window.__lap!.t));
      const s = (await screen(page, stop))!;
      // Whether the lap is still running (its frame loop counts on), and anything it threw.
      const ticks = await page.evaluate(() => new Promise<number>((r) => { const a = window.__lap!.frames; window.__lap!.redraw(); setTimeout(() => r(window.__lap!.frames - a), 500); }));
      const { desktop } = (await (await request.get(`/sequences/${RECORDING[stop]}/manifest.json`)).json()) as { desktop: Form };
      expect(Math.abs(s.frame - screenFrame(stop, local, desktop)), `${stop}: ${JSON.stringify(s)}; local ${local.toFixed(3)}; frames drawn in 0.5 s after a redraw: ${ticks}; errors: ${errors.join(" | ")}`).toBeLessThanOrEqual(2);
      expect(s.drawn).toBeGreaterThan(0);
    }
    // The bridge at its window's end: the last frame, and the clip's final totals beside it.
    const manifest = (await (await request.get("/sequences/traffic/manifest.json")).json()) as { desktop: { counts: { car: number; bus: number; truck: number }[] } };
    const totals = manifest.desktop.counts.at(-1);
    await toLocal(page, "vehicle-counter", READING["vehicle-counter"][1] + 0.05);
    await expect.poll(async () => (await screen(page, "vehicle-counter"))?.counts, { timeout: 90_000 }).toEqual(totals);
    expect(errors).toEqual([]);
  });

  test("frames load only near their chapter", async ({ page }) => {
    test.slow();
    const asked: { at: number; url: string }[] = [];
    let at = 0;
    page.on("request", (r) => r.url().includes("/sequences/") && asked.push({ at, url: r.url() }));
    // At the grid: nothing until the world has loaded, then only the next chapter's recording.
    await page.goto(LAP);
    await running(page);
    const early = asked.length;
    await settled(page);
    await screensIn(page);
    await page.waitForTimeout(3000);
    const named = (n: string) => asked.filter((r) => r.at === at && r.url.includes(`/sequences/${n}/`) && r.url.endsWith(".webp"));
    expect(early, "requested before the first frame").toBe(0);
    expect(named("delta")).toEqual([]);
    expect(named("traffic")).toEqual([]);
    // At Sector 1: its own recording and the next one's, but not the counter's, two chapters on.
    at = 1;
    await page.evaluate(() => (location.hash = "#f1-simulator"));
    await expect.poll(() => named("delta").length, { timeout: 20_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(2000);
    expect(named("traffic")).toEqual([]);
  });

  test("the timing tower lights its rows as Sector 2 passes", async ({ page, request }) => {
    test.slow();
    const { result } = (await (await request.get("/sequences/delta/manifest.json")).json()) as { result: Parameters<typeof towerRows>[0] };
    await page.goto(`${LAP}#lap-delta`);
    await running(page);
    await settled(page);
    await screensIn(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.tower() !== null), { timeout: 90_000 }).toBe(true);
    const { rows } = (await page.evaluate(() => window.__lap!.tower()))!;
    expect(rows).toEqual(towerRows(result).map((r) => JSON.parse(JSON.stringify(r))));
    const lit = () => page.evaluate(() => window.__lap!.tower()!.lit);
    const w = READING["lap-delta"];
    // Before the window: dark. At its end: every row. Back to its start: dark again.
    await toLocal(page, "lap-delta", w[0] - 0.08);
    await expect.poll(lit, { timeout: 90_000 }).toBe(0);
    await toLocal(page, "lap-delta", w[1] + 0.02);
    await expect.poll(lit, { timeout: 90_000 }).toBe(rows.length);
    await toLocal(page, "lap-delta", w[0] - 0.08);
    await expect.poll(lit, { timeout: 90_000 }).toBe(0);
  });

  test("a frame that can't load leaves the screen on the nearest it has", async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // Every third frame of the race fails (file numbers start at 001, frame indices at 0).
    const failed = (url: string) => (Number(/\/(\d{3})\.webp$/.exec(url)![1]) - 1) % 3 === 0;
    await page.route("**/sequences/f1/desktop/*.webp", (r) => (failed(r.request().url()) ? r.abort() : r.continue()));
    await page.goto(`${LAP}#f1-simulator`);
    await running(page);
    await settled(page);
    await screensIn(page);
    // Where the screen wants frame 21, one of the failed ones.
    const w = READING["f1-simulator"];
    await toLocal(page, "f1-simulator", w[0] + ((w[1] - w[0]) * 21) / 95);
    await expect.poll(async () => { const s = await screen(page, "f1-simulator"); return s ? s.loaded : 0; }, { timeout: 90_000 }).toBe(64);
    await atRest(page);
    const s = (await screen(page, "f1-simulator"))!;
    const want = frameAt(chapterAt(await page.evaluate(() => window.__lap!.t)).local, w, 96);
    expect(s.drawn).toBeGreaterThan(0);
    expect(s.frame % 3, JSON.stringify({ s, want })).not.toBe(0);
    expect(Math.abs(s.frame - want), JSON.stringify({ s, want })).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  for (const q of ["low", "med"] as const)
    test(`the world stays within its draw budget at q=${q}`, async ({ page }, info) => {
      test.skip(q === "med" && info.project.name !== "desktop", "the medium tier's caps are for desktops");
      // Every keyframe, each a software-rendered frame with the whole look and world: slow, and it is the
      // counts that matter here, not the time.
      test.setTimeout(480_000);
      // With the floor's mirror, which draws the scene once more: the car alone is 30 calls, twice.
      const cap = q === "low" ? { calls: 110, triangles: 250_000 } : { calls: 120, triangles: 400_000 };
      // On a desktop a smaller window of the same shape draws the same scene at every keyframe, and sooner.
      if (info.project.name === "desktop") await smaller(page);
      await page.goto(`/?force3d&still&q=${q}`);
      await running(page);
      await settled(page);
      // The busiest keyframe in each chapter (jumping, rather than scrolling and waiting for the camera to
      // settle, which takes long under software rendering with every pass on).
      const seen: Record<string, { calls: number; triangles: number }> = {};
      const keys = await page.evaluate(() => window.__lap!.keys.length);
      for (let k = 0; k < keys; k++) {
        await page.evaluate((k) => window.__lap!.jump(k), k);
        await canvasStats(page);
        const { calls, triangles, chapter } = await page.evaluate(() => ({ ...window.__lap!.info(), chapter: window.__lap!.chapter }));
        const id = lap.stops[chapter].id;
        seen[id] = { calls: Math.max(calls, seen[id]?.calls ?? 0), triangles: Math.max(triangles, seen[id]?.triangles ?? 0) };
      }
      expect(Object.keys(seen)).toHaveLength(lap.stops.length);
      for (const [id, r] of Object.entries(seen)) {
        expect(r.calls, `${id}: ${JSON.stringify(seen)}`).toBeLessThanOrEqual(cap.calls);
        expect(r.triangles, `${id}: ${JSON.stringify(seen)}`).toBeLessThanOrEqual(cap.triangles);
      }
    });

  test("a lap down and back leaks nothing", async ({ page }) => {
    // Two laps and every keyframe twice, in software: slow, and it is the counts that matter, not the time.
    test.setTimeout(480_000);
    await page.goto(LAP);
    await running(page);
    await settled(page);
    const keys = (await lapState(page)).keys.length;
    /** Scrolls all the way down, then back to the top, each time waiting until the lap has arrived; then
        stops at every keyframe, so whatever the camera ever frames has been drawn. */
    const lapDownAndBack = async () => {
      for (const end of [1, 0]) {
        await page.evaluate((end) => scrollTo(0, end ? document.documentElement.scrollHeight : 0), end);
        await expect
          .poll(() => page.evaluate((end) => Math.abs(window.__lap!.target - end) < 0.01 && window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0, end), { timeout: 90_000 })
          .toBe(true);
      }
      for (let k = 0; k < keys; k++) {
        await page.evaluate((k) => window.__lap!.jump(k), k);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      }
    };
    // The first lap uploads what the camera hadn't seen yet; a second must add nothing.
    await lapDownAndBack();
    const before = await page.evaluate(() => window.__lap!.info());
    await lapDownAndBack();
    const after = await page.evaluate(() => window.__lap!.info());
    expect({ geometries: after.geometries, textures: after.textures }).toEqual({ geometries: before.geometries, textures: before.textures });
    expect(before.geometries).toBeGreaterThan(20);
  });

  test("scrolling drives the lap", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await page.locator("#lap-delta").evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY));
    // Damping alone takes about 1.6 s to close a jump of this size to within 0.005 (its rate is pinned by
    // the unit tests). The lap moves for at most 0.1 s of any frame, so software rendering under a full
    // parallel run, with frames past 0.1 s, can stretch that several times over.
    await expect.poll(async () => {
      const s = await lapState(page);
      return s.chapter === 2 && Math.abs(s.t - s.target) < 0.005;
    }, { timeout: 12_000 }).toBe(true);
  });

  test("a deep link starts the camera at its chapter, with no fly-in from the grid", async ({ page }) => {
    await page.goto(`${LAP}#vehicle-counter`);
    await running(page);
    const s = await lapState(page);
    expect(s.chapter).toBe(3);
    expect(Math.abs(s.t - s.target)).toBeLessThan(0.01);
    expect(chapterAt(s.target).index).toBe(3);
  });

  test("a malformed #hash still starts the lap", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${LAP}#50%`);
    await running(page);
    expect(errors).toEqual([]);
  });

  test("End and Home land exactly on the lap's ends", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // This checks where the lap lands, not how fast: tests/lap-progress.test.ts pins the settling time.
    // Here the browser scrolls to the end on its own (smoothly), then the camera follows; with several
    // software-rendered pages at once, frames run long and both take far longer than the ~2.7 s they
    // take on a real screen, so the waits are generous.
    test.setTimeout(120_000);
    await page.goto(LAP);
    await running(page);
    // The loading done first, so the camera's frames don't share the CPU with it.
    await settled(page);
    const settle = { timeout: 25_000 };
    await page.keyboard.press("End");
    await expect.poll(async () => (await lapState(page)).target, settle).toBe(1);
    await expect.poll(async () => (await lapState(page)).t, settle).toBe(1);
    await page.keyboard.press("Home");
    await expect.poll(async () => (await lapState(page)).target, settle).toBe(0);
    await expect.poll(async () => (await lapState(page)).t, settle).toBe(0);
    const s = await lapState(page);
    expect(Number.isFinite(s.velocity)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("the phone's address bar showing or hiding doesn't move the lap", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(LAP);
    await running(page);
    await page.locator("#lap-delta").evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY + (e as HTMLElement).offsetHeight / 2));
    await expect.poll(async () => (await lapState(page)).chapter).toBe(2);
    const before = (await lapState(page)).target;
    await page.setViewportSize({ width: 412, height: 835 });
    await page.waitForTimeout(300);
    const after = await lapState(page);
    expect(after.chapter).toBe(2);
    expect(Math.abs(after.target - before)).toBeLessThan(0.01);
    await ctx.close();
  });

  /** How bright the picture is in each of 16 × 16 parts of it, 0–255. */
  const blocks = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          window.__lap!.redraw();
          requestAnimationFrame(() => {
            const c = document.createElement("canvas");
            c.width = c.height = 128;
            const x = c.getContext("2d")!;
            x.drawImage(document.getElementById("gl") as HTMLCanvasElement, 0, 0, 128, 128);
            const d = x.getImageData(0, 0, 128, 128).data;
            const sums = new Array<number>(256).fill(0);
            for (let i = 0; i < 128 * 128; i++) sums[((i >> 10) << 4) + ((i & 127) >> 3)] += (d[4 * i] + d[4 * i + 1] + d[4 * i + 2]) / 192;
            resolve(sums);
          });
        }),
    );

  for (const q of ["low", "med"]) {
  test(`losing the WebGL context keeps the text, and rendering comes back (q=${q})`, async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`/?force3d&still&q=${q}#f1-simulator`);
    await running(page);
    // With the whole set in: the car and every instanced mesh must come back, and at q=med every pass of the look, the depth of field and the streaks included.
    await settled(page);
    if (q === "med")
      await expect
        .poll(() => page.evaluate(() => window.__lap!.look().passes), { timeout: 90_000 })
        .toEqual(["tone", "bloom", "grain", "vignette", "ao", "dof", "ca", "warp", "liquid", "haze", "smoke", "streaks", "dirt"]);
    // The screens too: Sector 1's is in the shot of what its tool does.
    await screensIn(page);
    await toLocal(page, "f1-simulator", 0.5);
    await expect.poll(async () => (await screen(page, "f1-simulator"))?.drawn ?? 0, { timeout: 90_000 }).toBeGreaterThan(0);
    // With all its frames in: until then the nearest one that is stands in.
    await expect.poll(async () => { const s = await screen(page, "f1-simulator"); return !!s && s.loaded === s.frames; }, { timeout: 90_000 }).toBe(true);
    await atRest(page);
    const shown = (await screen(page, "f1-simulator"))!;
    await page.evaluate(() => window.__lap!.redraw());
    await page.waitForTimeout(300);
    const before = await canvasStats(page);
    const picture = await blocks(page);
    await page.evaluate(() => {
      const ext = (document.getElementById("gl") as HTMLCanvasElement).getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
      (window as unknown as { __lose: WEBGL_lose_context }).__lose = ext;
      ext.loseContext();
    });
    await page.waitForTimeout(300);
    await expect(page.getByRole("heading", { level: 4, name: chapters[0].headline })).toBeVisible();
    await page.evaluate(() => (window as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext());
    await expect.poll(() => canvasSpread(page), { timeout: 90_000 }).toBeGreaterThan(20);
    // The same view as before the loss, give or take a little.
    const after = await canvasStats(page);
    expect(Math.abs(after.mean - before.mean), JSON.stringify({ before, after })).toBeLessThan(before.mean * 0.1 + 2);
    // The screens show their pictures again, at the same frame: nowhere is the view another.
    await expect
      .poll(async () => { const now = await blocks(page); return Math.max(...now.map((v, i) => Math.abs(v - picture[i]))); }, { timeout: 90_000 })
      .toBeLessThan(6);
    expect((await screen(page, "f1-simulator"))!.frame).toBe(shown.frame);
    expect(errors).toEqual([]);
  });
  }

  for (const url of [LAP, "/?force3d&q=med&still"]) {
    test(`the first frame compiles no shader (${url})`, async ({ page }) => {
      await page.goto(url);
      await running(page);
      expect(await page.evaluate(() => window.__lap!.firstCompiles)).toBe(0);
    });
  }

  for (const url of [LAP, "/?force3d&q=med&still"]) {
    test(`no frame of the lap compiles a shader or makes a reflection (${url})`, async ({ page }) => {
      test.setTimeout(480_000);
      // What is compiled doesn't depend on how large the window is.
      await smaller(page);
      await page.goto(url);
      await running(page);
      await settled(page);
      await screensIn(page);
      if (url !== LAP) await expect.poll(() => page.evaluate(() => window.__lap!.look().passes), { timeout: 90_000 }).toEqual(expect.arrayContaining(["dof", "streaks"]));
      await expect.poll(() => page.evaluate(() => window.__lap!.set().studios), { timeout: 90_000 }).toBe(STUDIOS);
      const keys = await page.evaluate(() => window.__lap!.keys.length);
      for (let k = 0; k < keys; k++) {
        await page.evaluate((k) => window.__lap!.jump(k), k);
        await canvasStats(page);
      }
      expect(await page.evaluate(() => window.__lap!.lateCompiles)).toEqual([]);
    });
  }

  test("a click on a button partly under the strip still does what it says", async ({ page }) => {
    test.setTimeout(300_000);
    // Short enough that the panel rolls, and its button starts half covered.
    await page.setViewportSize({ width: 1000, height: 420 });
    await page.goto(LAP);
    await running(page);
    await goTo(page, PANELS.find((p) => p.stop === "f1-simulator")!.t);
    await revealed(page);
    const at = await page.evaluate(async () => {
      const strip = document.querySelector(".map")!;
      // Every panel in turn, rolled bit by bit, until one of its buttons straddles the strip's top.
      for (let t = 0; t <= 1; t += 0.004) {
        window.__lap!.to(t);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const top = strip.getBoundingClientRect().top;
        for (const b of document.querySelectorAll<HTMLElement>(".panel[data-tall][data-on] :is(button[data-opens], a[data-goes])")) {
          const r = b.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const p = parseFloat(getComputedStyle(b.closest(".panel")!).paddingBottom);
          if (r.bottom > innerHeight - p + 6 && r.top + 6 < top && document.elementFromPoint(x, r.top + 4) === b) return { x, y: r.top + 4, opens: b.dataset.opens, goes: b.dataset.goes };
        }
      }
      return null;
    });
    expect(at).not.toBeNull();
    await page.mouse.move(at!.x, at!.y);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.up();
    if (at!.goes) await expect(page).toHaveURL(new RegExp(`/${at!.goes}\\.html$`));
    else await expect(page.locator(`dialog#${at!.opens}`)).toBeVisible();
  });

  test("words found by the browser's own search bring the lap to them", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    // What closing the find bar does: the match becomes the selection.
    await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(".skills dd")!);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
    });
    await expect(page.locator(".panel:has(.skills)")).toHaveAttribute("data-on", "", { timeout: 20_000 });
  });

  test("printed, every panel's words are on the page", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await page.emulateMedia({ media: "print" });
    const panels = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".panel")].map((p) => ({ position: getComputedStyle(p).position, opacity: getComputedStyle(p).opacity, top: p.getBoundingClientRect().top, bottom: p.getBoundingClientRect().bottom })),
    );
    for (const [i, p] of panels.entries()) {
      expect(p).toMatchObject({ position: "static", opacity: "1" });
      if (i) expect(p.top).toBeGreaterThanOrEqual(panels[i - 1].bottom - 1);
    }
    await expect(page.locator("#gl")).toBeHidden();
  });

  test("?time starts the clock there, and ?still holds it", async ({ page }) => {
    await page.goto(`${LAP}&time=12.5`);
    await running(page);
    expect(await page.evaluate(() => window.__lap!.time)).toBe(12.5);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__lap!.time)).toBe(12.5);
  });

  test("with the textures never answering, the lap still comes alive at rest within about 8 seconds", async ({ page }) => {
    test.slow();
    // The requests hang: no answer, no error.
    await page.route("**/textures/**", () => undefined);
    await page.goto(LIVE);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.props), { timeout: 30_000 }).toBe("loaded");
    expect(await page.evaluate(() => window.__lap!.surfaces)).toBe("loading");
    // The models' own redraw done, nothing moves; past the wait, frames come at rest all the same.
    await page.waitForTimeout(1000);
    const framesIn = (ms: number) =>
      page.evaluate(async (ms) => {
        const a = window.__lap!.frames;
        await new Promise((r) => setTimeout(r, ms));
        return window.__lap!.frames - a;
      }, ms);
    await expect.poll(() => framesIn(2000), { timeout: 25_000, intervals: [0] }).toBeGreaterThanOrEqual(1);
    expect(await page.evaluate(() => window.__lap!.surfaces)).toBe("loading");
  });

  test("?clean hides everything but the scene", async ({ page }) => {
    await page.goto(`${LAP}&clean`);
    await running(page);
    for (const sel of [".hud", ".map", "h1"]) expect(await page.locator(sel).evaluate((e) => getComputedStyle(e).visibility)).toBe("hidden");
    await expect.poll(() => canvasSpread(page)).toBeGreaterThan(20);
  });

  test("?s= jumps to a keyframe", async ({ page }) => {
    await page.goto(`${LAP}&s=1`);
    await running(page);
    const s = await lapState(page);
    expect(Math.abs(s.target - s.keys[1])).toBeLessThan(0.002);
    expect(Math.abs(s.t - s.target)).toBeLessThan(0.01);
  });

  test("keeps drawing at rest, never more than 30 frames a second", async ({ page }) => {
    await page.goto(LIVE);
    await running(page);
    await settled(page);
    await page.waitForTimeout(300);
    // Over 2 s: the software renderer here is slow, so the gate may space resting frames up to a second.
    const a = (await lapState(page)).frames;
    await page.waitForTimeout(2000);
    const b = (await lapState(page)).frames;
    expect(b).toBeGreaterThan(a);
    expect(b - a).toBeLessThanOrEqual(2 * 30 + 2);
  });

  test("waits for its first chapter before drawing at rest", async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    // Every model and texture is held: none lands, so none asks for a redraw of its own.
    await page.route(/\/(models|textures)\//, async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto(LIVE);
    await running(page);
    await page.waitForTimeout(500);
    const a = (await lapState(page)).frames;
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.__lap!.props)).toBe("loading");
    expect((await lapState(page)).frames).toBe(a);
    release();
    await settled(page);
    const b = (await lapState(page)).frames;
    await expect.poll(async () => (await lapState(page)).frames, { timeout: 10_000 }).toBeGreaterThan(b);
  });

  test("stops drawing in a hidden tab", async ({ page }) => {
    await page.goto(LIVE);
    await running(page);
    await settled(page);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(200);
    const a = (await lapState(page)).frames;
    await page.waitForTimeout(600);
    expect((await lapState(page)).frames).toBe(a);
  });

  test("with ?still, draws only when something moves", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    // The models and the surfaces, arriving after the first frame, each ask for one redraw:
    // let them settle.
    await settled(page);
    // The recordings' first pictures too, and the other sets' reflections, made while nothing else runs.
    await screensIn(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.set().studios), { timeout: 90_000 }).toBe(STUDIOS);
    await page.waitForTimeout(1500);
    const a = (await lapState(page)).frames;
    await page.waitForTimeout(500);
    expect((await lapState(page)).frames).toBe(a);
    await page.evaluate(() => scrollBy(0, 600));
    await expect.poll(async () => (await lapState(page)).frames).toBeGreaterThan(a + 5);
  });

  test("?chapter= jumps to a chapter", async ({ page }) => {
    await page.goto(`${LAP}&chapter=paddock`);
    await running(page);
    expect((await lapState(page)).chapter).toBe(5);
  });
});

test.describe("the words over the scene", () => {
  test("on a phone, the words stand at the foot, with the scene above them", async ({ page }) => {
    test.skip(!isPhone(page), "the phone layout");
    test.slow();
    await page.goto(LAP);
    await running(page);
    for (const { stop, beat, t } of PANELS) {
      await goTo(page, t);
      const top = await page.evaluate(() => document.querySelector(".panel[data-on]:not([data-tall]) .words")!.getBoundingClientRect().top / innerHeight);
      expect(top, `${stop} ${beat + 1}`).toBeGreaterThan(0.33);
    }
  });

  test("on a wide screen, they keep to their side and leave most of the frame to the scene", async ({ page }) => {
    test.skip(isPhone(page), "phones stand them at the foot");
    test.slow();
    await page.goto(LAP);
    await running(page);
    for (const { stop, beat, t } of PANELS) {
      await goTo(page, t);
      const p = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>(".panel[data-on]")!;
        const r = el.querySelector(".words")!.getBoundingClientRect();
        return { side: el.dataset.side, left: r.left / innerWidth, right: r.right / innerWidth };
      });
      const where = `${stop} ${beat + 1}: ${JSON.stringify(p)}`;
      if (p.side === "left") expect(p.right, where).toBeLessThanOrEqual(0.45);
      if (p.side === "right") expect(p.left, where).toBeGreaterThanOrEqual(0.55);
    }
  });

  test("a panel comes and goes with its shot, and its words are in the page all along", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    const read = () =>
      page.evaluate(() => {
        const p = document.querySelector<HTMLElement>("#f1-simulator .panel")!;
        return { text: p.textContent!.trim().length > 50, opacity: Number(getComputedStyle(p).opacity), hidden: p.closest("[hidden], [inert], [aria-hidden=true]") !== null };
      });
    expect(await read()).toEqual({ text: true, opacity: 0, hidden: false });
    await goTo(page, PANELS.find((p) => p.stop === "f1-simulator")!.t);
    expect(await read()).toEqual({ text: true, opacity: 1, hidden: false });
    await goTo(page, 1);
    expect(await read()).toEqual({ text: true, opacity: 0, hidden: false });
  });
});

test.describe("the sectors", () => {
  const f1 = (beat: number) => PANELS.find((p) => p.stop === "f1-simulator" && p.beat === beat)!.t;
  const swing = (page: Page) => page.evaluate(() => window.__lap!.swing());

  test("the camera swings to a project's part as the scroll gets there, its name goes with it, and back", async ({ page }) => {
    test.slow();
    await page.goto(LAP);
    await running(page);
    await goTo(page, f1(0));
    expect(await swing(page)).toEqual({ zone: 0, busy: false });
    await expect(page.locator(".panel[data-on] [data-name]")).toHaveText(chapters[0].name);
    for (const [beat, zone] of [[1, 1], [2, 2], [1, 1], [0, 0]]) {
      // Scrolled there, not put there: how many frames the swing takes, at most a tenth of a second each.
      const frames = await page.evaluate(
        async ([local, zone]) => {
          const el = document.getElementById("f1-simulator")!;
          const lap = window.__lap!;
          scrollTo({ top: el.getBoundingClientRect().top + scrollY + local * el.offsetHeight, behavior: "instant" });
          let n = 0;
          let seen = false;
          for (let i = 0; i < 400; i++) {
            await new Promise((r) => requestAnimationFrame(r));
            const s = lap.swing();
            if (s.busy) (seen = true), n++;
            if (seen && !s.busy && s.zone === zone) break;
          }
          return seen ? n : -1;
        },
        [chapterAt(f1(beat)).local, zone],
      );
      expect(frames, `to panel ${beat + 1}`).toBeGreaterThan(0);
      await revealed(page);
      expect((await swing(page)).zone).toBe(zone);
      const on = page.locator(".panel[data-on]");
      await expect(on).toHaveCount(1);
      await expect(on.locator("[data-name]")).toHaveText(chapters[0].name);
    }
  });

  test("a jump into the middle of one lands there, with no swing", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await goTo(page, f1(1));
    expect(await swing(page)).toEqual({ zone: 1, busy: false });
    await expect(page.locator(".panel[data-on]")).toHaveCount(1);
  });

  test("the header says which half of the lap this is: the projects, then the experience", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    const acts = () => page.locator("[data-act]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.state ?? ""));
    expect(await acts()).toEqual(["", ""]);
    for (const { stop, beat, t } of PANELS) {
      await goTo(page, t);
      expect(await acts(), `${stop} ${beat + 1}`).toEqual(stop === "grid" || stop === "contact" ? ["", ""] : stop === "paddock" ? ["", "small"] : ["small", ""]);
    }
    if (isPhone(page)) return;
    // Beside the name, clear of the links.
    await goTo(page, f1(1));
    const [act, name, links] = await page.evaluate(() => ['[data-act="f1-simulator"]', ".wordmark", ".hud nav, .sound-toggle"].map((q) => document.querySelector(q)!.getBoundingClientRect().toJSON() as DOMRect));
    expect(act.left).toBeGreaterThan(name.right);
    expect(act.right).toBeLessThan(links.left);
  });
});

test.describe("the cursor", () => {
  test("the cursor follows the pointer, grows over a link and gives way over the checker's text box", async ({ page }) => {
    test.skip(isPhone(page), "fine pointers only");
    test.slow();
    await page.goto(`${LAP}&chapter=pit-lane`);
    await toChecker(page);
    // Loading can hold the main thread (and the ring with it) for seconds under the software renderer.
    await settled(page);
    const cursor = page.locator(".cursor");
    await expect(cursor).toHaveCount(1);
    const shape = (css: string) => page.locator(css).first().evaluate((e) => getComputedStyle(e).cursor);
    // Until the lap's own cursor is there, the system's is.
    expect(await shape("body")).not.toBe("none");
    const centre = () => cursor.evaluate((c) => { const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(900, 300);
    await page.mouse.move(1000, 400, { steps: 4 });
    expect(await shape("body")).toBe("none");
    expect(await shape(".map a")).toBe("none");
    // The dot is where the pointer is, at once.
    const dot = (await page.locator(".cursor-dot").boundingBox())!;
    expect([dot.x + dot.width / 2, dot.y + dot.height / 2]).toEqual([1000, 400]);
    // Within 2 px of the pointer in 2 s, or where it was then.
    let c = await centre();
    for (const until = Date.now() + 2_000; Math.hypot(c.x - 1000, c.y - 400) >= 2 && Date.now() < until; c = await centre()) await page.waitForTimeout(50);
    expect(Math.hypot(c.x - 1000, c.y - 400), `the ring at ${JSON.stringify(c)}`).toBeLessThan(2);
    await page.locator(".map a").first().hover();
    await expect(cursor).toHaveAttribute("data-state", "link");
    // Grown, it is still round the pointer.
    const over = (await page.locator(".map a").first().boundingBox())!;
    await expect.poll(async () => { const at = await centre(); return Math.hypot(at.x - over.x - over.width / 2, at.y - over.y - over.height / 2); }).toBeLessThan(3);
    await page.locator('.panel [data-opens="try"]').click();
    await expect(page.locator("dialog#try[open]")).toHaveCount(1);
    await expect(cursor).toBeHidden();
    // Once the checker's code is in (it loads as the sheet opens; until then its text box is disabled).
    await expect(page.locator("dialog#try textarea")).toBeEnabled({ timeout: 15_000 });
    expect(await page.locator("dialog#try textarea").evaluate((t) => getComputedStyle(t).cursor)).toBe("text");
    expect(await shape("dialog#try h2")).not.toBe("none");
  });

  test("no cursor of its own on a phone", async ({ page }) => {
    test.skip(!isPhone(page), "the phone layout");
    await page.goto(LAP);
    await running(page);
    await expect(page.locator(".cursor")).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).cursor)).not.toBe("none");
  });
});

test.describe("sheets and the pointer", () => {
  test("a drag from inside a sheet out onto the backdrop leaves it open; a click on the backdrop closes it", async ({ page }) => {
    test.skip(isPhone(page), "a mouse drag");
    test.slow();
    await page.goto(`${LAP}&chapter=pit-lane`);
    await toChecker(page);
    await page.locator('.panel [data-opens="try"]').click();
    const sheet = page.locator("dialog#try[open]");
    await expect(sheet).toHaveCount(1);
    const box = (await sheet.boundingBox())!;
    const h2 = (await page.locator("dialog#try h2").boundingBox())!;
    // Selecting the heading's words, and letting go past the sheet's edge.
    await page.mouse.move(h2.x + 4, h2.y + h2.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 40, h2.y + h2.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(sheet).toHaveCount(1);
    await page.mouse.click(box.x + box.width + 40, box.y + 20);
    await expect(page.locator("dialog[open]")).toHaveCount(0);
  });
});

test.describe("long jumps", () => {
  /** Records the warp's peak in every animation frame, from page load. */
  const recordWarp = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __maxWarp: number };
      w.__maxWarp = 0;
      const tick = () => {
        w.__maxWarp = Math.max(w.__maxWarp, window.__lap?.look().warp ?? 0);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  const maxWarp = (page: Page) => page.evaluate(() => (window as unknown as { __maxWarp: number }).__maxWarp);
  const resetWarp = (page: Page) => page.evaluate(() => ((window as unknown as { __maxWarp: number }).__maxWarp = 0));
  const stopIndex = (id: string) => lap.stops.findIndex((s) => s.id === id);
  /** The camera is at the chapter `id` (where its link lands), at rest, with no speed. */
  const cutTo = (page: Page, id: string, cuts: number) =>
    expect
      .poll(
        () =>
          page.evaluate(
            ([i, cuts]) => window.__lap!.chapter === i && window.__lap!.cuts === cuts && window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0,
            [stopIndex(id), cuts] as const
          ),
        { timeout: 10_000 }
      )
      .toBe(true);

  test("a map link far away cuts there inside a warp", async ({ page }) => {
    test.slow();
    await recordWarp(page);
    await page.goto(LAP);
    await running(page);
    await settled(page);
    expect(await page.evaluate(() => window.__lap!.cuts)).toBe(0);
    await resetWarp(page);
    await page.locator(`[data-stop-link="${stopIndex("contact")}"]`).click();
    await cutTo(page, "contact", 1);
    expect(await maxWarp(page)).toBe(1);
    // Then the warp fades.
    await expect.poll(() => page.evaluate(() => window.__lap!.look().warp), { timeout: 10_000 }).toBe(0);
  });

  test("Another lap cuts back to the grid", async ({ page }) => {
    test.slow();
    await page.goto(`${LAP}&chapter=contact`);
    await running(page);
    await page.locator('#contact a.pill[href="#grid"]').click();
    await cutTo(page, "grid", 1);
    expect(await page.evaluate(() => window.__lap!.t)).toBeLessThan(0.02);
  });

  test("See the work still flies", async ({ page }) => {
    test.slow();
    await page.goto(LAP);
    await running(page);
    await settled(page);
    await page.locator('#grid a.pill[href="#f1-simulator"]').click();
    // Once the page has read the scroll, the camera is on its way, not there.
    await expect.poll(() => page.evaluate(() => window.__lap!.target), { timeout: 10_000 }).toBeGreaterThan(0.07);
    const s = await page.evaluate(() => ({ t: window.__lap!.t, target: window.__lap!.target, cuts: window.__lap!.cuts }));
    expect(s.t).toBeLessThan(s.target);
    expect(s.cuts).toBe(0);
  });

  test("three map links in a row make three cuts, and the lap rests after", async ({ page }) => {
    test.slow();
    await page.goto(LAP);
    await running(page);
    await settled(page);
    const ids = ["contact", "lap-delta", "pit-lane"];
    for (const [n, id] of ids.entries()) {
      await page.locator(`[data-stop-link="${stopIndex(id)}"]`).click();
      await cutTo(page, id, n + 1);
    }
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => ({ cuts: window.__lap!.cuts, velocity: window.__lap!.velocity, still: window.__lap!.t === window.__lap!.target }))).toEqual({ cuts: 3, velocity: 0, still: true });
  });

  test("End and Home cut to the ends of the lap", async ({ page }) => {
    test.slow();
    await page.goto(LAP);
    await running(page);
    await settled(page);
    await page.keyboard.press("End");
    await expect.poll(() => page.evaluate(() => ({ t: window.__lap!.t, cuts: window.__lap!.cuts })), { timeout: 10_000 }).toEqual({ t: 1, cuts: 1 });
    await page.keyboard.press("Home");
    await expect.poll(() => page.evaluate(() => ({ t: window.__lap!.t, cuts: window.__lap!.cuts })), { timeout: 10_000 }).toEqual({ t: 0, cuts: 2 });
  });

  test("/#work, /#top and /#try land where they used to", async ({ page }) => {
    test.slow();
    for (const [hash, id] of [["work", "f1-simulator"], ["top", "grid"], ["try", "pit-lane"]] as const) {
      // A fresh load each time: going from one #hash to another on the same page only scrolls.
      await page.goto("about:blank");
      await page.goto(`${LAP}#${hash}`);
      await running(page);
      await expect.poll(() => page.evaluate(() => window.__lap!.chapter), { timeout: 10_000, message: hash }).toBe(stopIndex(id));
      if (hash === "try") {
        await expect(page.locator("dialog#try[open]")).toHaveCount(1);
        await expect(page.locator("dialog#try h2")).toBeFocused();
      } else {
        await expect(page.locator("dialog[open]")).toHaveCount(0);
      }
    }
  });
});

test.describe("the finish", () => {
  test.use({ viewport: SMALL });
  test("lights a column a step, then sends the car off into black, and scrolling back undoes it", async ({ page }) => {
    test.slow();
    await page.goto(LIVE);
    await running(page);
    const to = (screens: number) =>
      page.evaluate((s) => scrollTo({ top: document.getElementById("contact")!.getBoundingClientRect().top + scrollY + s * innerHeight, behavior: "instant" }), screens);
    const finish = () => page.evaluate(() => window.__lap!.launch());
    await to(LIGHTS_AT - 0.05);
    await atRest(page);
    expect(await finish()).toMatchObject({ lit: 0, gone: 0, black: 0 });
    for (const n of [1, 2, 5]) {
      await to(LIGHTS_AT + (n - 0.5) * STEP);
      await expect.poll(async () => (await finish()).lit, { timeout: 60_000 }).toBe(n);
    }
    await to(GO_AT + 0.05);
    await expect.poll(async () => (await finish()).black, { timeout: 90_000 }).toBe(1);
    expect((await finish()).gone).toBeGreaterThan(8);
    // The picture is gone, and the words are not.
    await expect(page.locator("#gl")).toHaveCSS("opacity", "0");
    await expect(page.locator(".contact-email a")).toBeInViewport();
    await expect(page.locator(".panel:has(.contact-email)")).toHaveCSS("opacity", "1");
    await to(LIGHTS_AT + 2.5 * STEP);
    await expect.poll(async () => { const l = await finish(); return [l.lit, l.gone, l.black]; }, { timeout: 90_000 }).toEqual([3, 0, 0]);
    await expect(page.locator("#gl")).toHaveCSS("opacity", "1");
  });

  test("once it is black the words go to the middle, and back with the picture; ones taller than the screen stay", async ({ page }) => {
    /** How far the furthest line of words is from the screen's middle, sideways. */
    const off = () =>
      page.evaluate(() =>
        Math.max(
          ...[...document.querySelectorAll(".stop-contact .words > *")].map((e) => {
            const r = document.createRange();
            r.selectNodeContents(e);
            const b = r.getBoundingClientRect();
            return Math.abs((b.left + b.right) / 2 - document.documentElement.clientWidth / 2);
          }),
        ),
      );
    await page.setViewportSize({ width: 960, height: 760 });
    await page.goto(LAP);
    await running(page);
    const before = globalT(lap.stops.length - 1, 0.45);
    await goTo(page, before);
    expect(await off()).toBeGreaterThan(150);
    await goTo(page, 1);
    await expect.poll(off, { timeout: 30_000 }).toBeLessThan(12);
    expect((await page.locator(".contact-line").innerText()).replace(/\s+/g, " ")).toBe(site.availability);
    await goTo(page, before);
    await expect.poll(off, { timeout: 30_000 }).toBeGreaterThan(150);
    await page.setViewportSize(SMALL);
    await goTo(page, 1);
    await expect(page.locator("#gl")).toHaveCSS("opacity", "0");
    expect(await off()).toBeGreaterThan(100);
  });
});

test.describe("the skills on the open car", () => {
  const skills = PANELS.at(-2)!;

  test("each part's skills have a line to it, clear of every other label, and pointing at one lifts its part", async ({ page }) => {
    test.skip(isPhone(page), "phones list the skills");
    test.slow();
    await page.goto(LAP);
    await running(page);
    await settled(page);
    await goTo(page, skills.t);
    const pins = await page.evaluate(() => window.__lap!.pins());
    expect(pins.map((p) => p.name)).toEqual(lap.car.skills.map((s) => s.part));
    const v = page.viewportSize()!;
    const boxes = await page.locator(".skills [data-part]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    for (const p of pins) {
      expect(p.x > 0 && p.x < v.width && p.y > 0 && p.y < v.height, `${p.name}: its part is on screen`).toBe(true);
      expect(boxes.some((b) => p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom), `${p.name}: its part isn't under words`).toBe(false);
    }
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    // No line crosses another.
    const lines = await page.locator(".skills").evaluate((dl) =>
      [...dl.parentElement!.querySelectorAll(".leaders path")].map((p) => p.getAttribute("d")!.match(/-?[\d.]+/g)!.map(Number)).map((n) => Array.from({ length: n.length / 2 - 1 }, (_, i) => n.slice(2 * i, 2 * i + 4))),
    );
    const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    const cross = ([ax, ay, bx, by]: number[], [cx, cy, dx, dy]: number[]) => turn(ax, ay, bx, by, cx, cy) !== turn(ax, ay, bx, by, dx, dy) && turn(cx, cy, dx, dy, ax, ay) !== turn(cx, cy, dx, dy, bx, by);
    lines.forEach((a, i) => lines.slice(i + 1).forEach((b, j) => expect(a.some((s) => b.some((r) => cross(s, r))), `${pins[i].name} and ${pins[i + 1 + j].name}`).toBe(false)));
    // The floor lies low in the picture: held up, its line's end rises with it.
    const y = (part: string) => page.evaluate((part) => window.__lap!.pins().find((p) => p.name === part)!.y, part);
    const was = await y("floor");
    await page.locator('.skills [data-part="floor"] dd').hover();
    await expect.poll(() => y("floor"), { timeout: 60_000 }).toBeLessThan(was - 4);
    // On a tool only its part is marked, with no line to it.
    await goTo(page, PANELS.find((p) => p.stop === "f1-simulator" && p.beat === 1)!.t);
    expect((await page.evaluate(() => window.__lap!.pins())).map((p) => p.name)).toEqual([lap.car.why["f1-simulator"].part]);
  });

  test("the floating car turns to the mouse, and none of the skills' parts goes under the words", async ({ page }) => {
    test.skip(isPhone(page), "a touch has no pointer to turn to");
    test.slow();
    await page.goto(LAP.replace("&still", ""));
    await running(page);
    await settled(page);
    await goTo(page, skills.t);
    const v = page.viewportSize()!;
    const pins = () => page.evaluate(() => window.__lap!.pins());
    // How far apart its ends look: the camera leans to the mouse as well, which slides both of them alike.
    const length = async () => {
      const at = Object.fromEntries((await pins()).map((p) => [p.name, p.x]));
      return at["front-wing"] - at["rear-wing"];
    };
    // It swings for some 3 seconds of the lap's time, at most a quarter of one a frame.
    const rest = async () => {
      const from = (await lapState(page)).frames;
      await page.waitForTimeout(3500);
      await expect.poll(async () => (await lapState(page)).frames - from, { timeout: 120_000 }).toBeGreaterThan(18);
    };
    const boxes = await page.locator(".skills [data-part]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    const xs: number[] = [];
    for (const [x, y] of [[8, 8], [v.width - 8, v.height - 8]]) {
      await page.mouse.move(x, y);
      await rest();
      xs.push(await length());
      for (const p of await pins()) expect(boxes.some((b) => p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom), `${p.name}, mouse at ${x}, ${y}`).toBe(false);
    }
    expect(xs[1] - xs[0]).toBeGreaterThan(10);
  });

  test("the car bounces as its fall ends, and hovers on", async ({ page }) => {
    test.slow();
    if (!isPhone(page)) await smaller(page);
    await page.goto(LAP.replace("&still", ""));
    await running(page);
    await settled(page);
    const track = (ms: number) =>
      page.evaluate(
        (ms) =>
          new Promise<number[]>((done) => {
            const ys: number[] = [];
            const from = performance.now();
            const read = () => {
              ys.push(window.__lap!.part("cockpit")![1]);
              if (performance.now() - from < ms) requestAnimationFrame(read);
              else done(ys);
            };
            read();
          }),
        ms,
      );
    // Scrolled through the fall, not put past it.
    const [from, to] = await page.evaluate(() => {
      const y = document.getElementById("f1-simulator")!.offsetTop;
      return [y - 0.6 * innerHeight, y + 0.7 * innerHeight];
    });
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), from);
    await expect.poll(() => page.evaluate(() => window.__lap!.velocity), { timeout: 60_000 }).toBe(0);
    // Watched from before it lets go: a slow computer is still falling when the scroll is done.
    const bouncing = track(10_000);
    for (let i = 1; i <= 12; i++) {
      await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), from + ((to - from) * i) / 12);
      await page.waitForTimeout(60);
    }
    const bounce = await bouncing;
    expect(Math.max(...bounce) - Math.min(...bounce)).toBeGreaterThan(0.1);
    await page.waitForTimeout(8_000);
    const hover = await track(9_000);
    const drifts = Math.max(...hover) - Math.min(...hover);
    expect(drifts).toBeGreaterThan(0.02);
    expect(drifts).toBeLessThan(0.1);
  });

  test("in the paddock the pointer pushes a floating part as it goes by, which drifts back", async ({ page }) => {
    test.skip(isPhone(page), "a mouse");
    test.slow();
    await page.goto(LAP.replace("&still", ""));
    await running(page);
    await settled(page);
    await goTo(page, skills.t);
    const wing = () => page.evaluate(() => window.__lap!.pins().find((p) => p.name === "front-wing")!);
    const pushed = () => page.evaluate(() => window.__lap!.pushed());
    expect(await pushed()).toBe(false);
    const { x, y } = await wing();
    await page.mouse.move(x - 160, y);
    await page.mouse.move(x + 160, y, { steps: 6 });
    await expect.poll(pushed).toBe(true);
    // On its own clock, a quarter of a second a frame at most: back in its place, and nothing left to draw for.
    await expect.poll(pushed, { timeout: 120_000 }).toBe(false);
    // On the grid, where it stands, the car is not.
    await goTo(page, 0.01);
    await page.mouse.move(400, 300);
    await page.mouse.move(900, 400, { steps: 6 });
    expect(await pushed()).toBe(false);
  });

  // Type is set a little taller on one system than on another: a panel with only just enough room overflows there.
  test("they have room to spare on short, wide screens", async ({ page }) => {
    test.skip(isPhone(page), "phones list the skills");
    await page.goto(`${LAP}&fx=none`);
    await running(page);
    for (const [width, height] of [[1366, 657], [1366, 608], [1152, 608], [1024, 608], [960, 608], [1440, 736], [1920, 737]]) {
      await page.setViewportSize({ width, height });
      const spare = await page.locator(".panel:has(.skills)").evaluate((panel) => {
        const words = panel.querySelector<HTMLElement>(".words")!;
        const { paddingTop, paddingBottom } = getComputedStyle(panel);
        const room = panel.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
        words.style.height = "auto";
        words.style.alignSelf = "start";
        const spare = 1 - words.getBoundingClientRect().height / room;
        words.removeAttribute("style");
        return spare;
      });
      expect(spare, `${width}×${height}: the part of the height left over`).toBeGreaterThan(0.04);
    }
  });

  test("on a phone they are a list, without lines", async ({ page }) => {
    test.skip(!isPhone(page), "the phone layout");
    await page.goto(LAP);
    await running(page);
    await goTo(page, skills.t);
    await expect(page.locator(".skills")).toBeVisible();
    for (const l of await page.locator(".leaders").all()) await expect(l).toBeHidden();
  });
});

test("the pit lane shows a project at a time, each with its own words", async ({ page }) => {
  await page.goto(LAP);
  await running(page);
  for (const { beat, t } of PANELS.filter((p) => p.stop === "pit-lane")) {
    await goTo(page, t);
    // Its name over the whole car, then what it does beside its part.
    const project = pit[beat >> 1];
    await expect(page.locator(".panel[data-on] [data-name]")).toHaveText(project.title);
    if (beat % 2) await expect(page.locator(".panel[data-on] .lede")).toHaveText(project.short);
  }
});

test.describe("the sheets", () => {
  /** Opens the paddock's full history from its button. */
  async function openFirst(page: Page) {
    await page.goto(`${LAP}&chapter=paddock`);
    await running(page);
    const button = page.locator('.panel [data-opens="history"]').first();
    await button.focus();
    await page.keyboard.press("Shift");
    const beat = await button.evaluate((b) => [...b.closest(".stop")!.querySelectorAll(".panel")].indexOf(b.closest(".panel")!));
    await goTo(page, PANELS.find((p) => p.stop === "paddock" && p.beat === beat)!.t);
    await button.click();
    const sheet = page.locator("dialog.sheet[open]");
    await expect(sheet).toHaveCount(1);
    return { button, sheet };
  }
  const inSheet = (page: Page) => page.evaluate(() => !!document.activeElement?.closest("dialog.sheet[open]"));

  test("a button opens its sheet, and Escape brings focus back", async ({ page }) => {
    const { button, sheet } = await openFirst(page);
    await expect(sheet).toHaveAttribute("id", (await button.getAttribute("data-opens"))!);
    await expect(sheet.locator("h2")).toBeFocused();
    await expect(sheet.locator("h2")).toHaveText(lap.history);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog.sheet[open]")).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("Tab stays inside an open sheet", async ({ page }) => {
    await openFirst(page);
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press(i % 7 === 6 ? "Shift+Tab" : "Tab");
      expect(await inSheet(page), `after ${i + 1} presses`).toBe(true);
    }
  });

  test("the close button and the backdrop close a sheet", async ({ page }) => {
    const { button, sheet } = await openFirst(page);
    await sheet.locator("[data-close]").click();
    await expect(page.locator("dialog.sheet[open]")).toHaveCount(0);
    await expect(button).toBeFocused();
    await button.click();
    await expect(page.locator("dialog.sheet[open]")).toHaveCount(1);
    // A click on the backdrop: beside the sheet, inside the window.
    const box = (await page.locator("dialog.sheet[open]").boundingBox())!;
    const vw = page.viewportSize()!;
    await page.mouse.click(box.x > 20 ? box.x / 2 : vw.width / 2, box.y > 20 ? box.y / 2 : vw.height - 6);
    await expect(page.locator("dialog.sheet[open]")).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("with a sheet open, the page and the camera hold", async ({ page }) => {
    const { sheet } = await openFirst(page);
    const before = await page.evaluate(() => ({ y: scrollY, target: window.__lap!.target }));
    await page.mouse.move(10, 300);
    await page.mouse.wheel(0, 2000);
    await page.keyboard.press("Space");
    await page.keyboard.press("PageDown");
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => ({ y: scrollY, target: window.__lap!.target }))).toEqual(before);
    // A new window size re-lays the page: the reader keeps their place in the lap, as always.
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.waitForTimeout(300);
    await expect(sheet).toHaveAttribute("open", "");
    const resized = await page.evaluate(() => ({ y: scrollY, target: window.__lap!.target }));
    expect(resized.target).toBeCloseTo(before.target, 3);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => scrollY)).toBe(resized.y);
  });

  /** A press on the picture, where the car is and no words are. */
  const pressCar = async (page: Page) => {
    const { width, height } = page.viewportSize()!;
    const at = { x: width * 0.62, y: height * 0.3 };
    if (isPhone(page)) await page.touchscreen.tap(at.x, at.y);
    else await page.mouse.click(at.x, at.y);
  };

  test("a press on each project's car goes to that project's page, and back lands on it again", async ({ page }) => {
    test.setTimeout(240_000);
    const names = [...chapters.map((c) => ({ id: c.id, name: c.name, stop: c.id as string, beat: 0 })), ...pit.map((p, i) => ({ id: p.id, name: p.title, stop: "pit-lane", beat: 2 * i }))];
    // The first, one in the middle and the last: the rest are the same code.
    for (const { id, name, stop, beat } of [names[0], names[3], names[5]]) {
      await page.goto("about:blank");
      await page.goto(LAP);
      await running(page);
      const { t } = PANELS.find((p) => p.stop === stop && p.beat === beat)!;
      await goTo(page, t);
      await pressCar(page);
      await expect(page).toHaveURL(new RegExp(`/${id}\\.html$`));
      await expect(page.locator("h1")).toHaveText(name);
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`#${id}$`));
      await running(page);
      await expect.poll(() => page.evaluate(() => document.querySelector<HTMLElement>(".panel[data-on][data-project]")?.dataset.project)).toBe(id);
    }
  });

  test("a project's name opens it too; a drag, its other words and the paddock's picture open nothing", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await goTo(page, PANELS.find((p) => p.stop === "f1-simulator" && p.beat === 1)!.t);
    const open = page.locator("dialog[open]");
    await page.locator(".panel[data-on] .lede").click();
    if (!isPhone(page)) {
      const { width, height } = page.viewportSize()!;
      await page.mouse.move(width * 0.6, height * 0.3);
      await page.mouse.down();
      await page.mouse.move(width * 0.7, height * 0.35, { steps: 4 });
      await page.mouse.up();
    }
    await page.waitForTimeout(200);
    await expect(open).toHaveCount(0);
    await goTo(page, PANELS.find((p) => p.stop === "paddock" && p.beat === 1)!.t);
    await pressCar(page);
    await page.waitForTimeout(200);
    await expect(open).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/");
    await goTo(page, PANELS.find((p) => p.stop === "f1-simulator" && p.beat === 1)!.t);
    await page.locator(".panel[data-on] [data-name]").click();
    await expect(page).toHaveURL(/\/f1-simulator\.html$/);
  });

  for (const [stop, id] of [["paddock", "history"], ["paddock", "interests"]] as const)
    test(`axe passes with ${id} open`, async ({ page }) => {
      await page.goto(LAP);
      await running(page);
      // Its button's own panel: focus brings it, wherever it is in the stop.
      await page.locator(`#${stop} .panel [data-opens="${id}"]`).first().focus();
      await atRest(page);
      await page.keyboard.press("Enter");
      await expect(page.locator(`dialog#${id}[open]`)).toHaveCount(1);
      await revealed(page);
      expect(await axe(page)).toEqual([]);
    });
});

test.describe("the strip along the foot", () => {
  const fill = (page: Page, i: number) => page.locator(`[data-stop-link="${i}"]`).evaluate((a: HTMLElement) => Number(a.style.getPropertyValue("--driven") || 0));

  test("its bars, its current stop and the page's colour follow the lap", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await expect(page.locator('[aria-current="step"]')).toHaveText("Grid");
    await goTo(page, globalT(2, 0.5));
    await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
    await expect(page.locator('[aria-current="step"]')).toHaveText("Sector 2");
    await expect(page.locator('[data-stop-link="2"] .map-label')).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-at", "lap-delta");
    expect([await fill(page, 1), await fill(page, 2), await fill(page, 3)]).toEqual([1, 0.5, 0]);
  });

  test("the map's links take the lap to their chapter", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await page.locator('[data-stop-link="5"]').click();
    await expect.poll(async () => (await lapState(page)).chapter, { timeout: 15_000 }).toBe(5);
  });

  test("the speed isn't shown at rest, rises while scrolling, and stays within 0–360", async ({ page }) => {
    // After End the lap flies the rest of the way, at most 0.1 s of it per frame.
    test.slow();
    await page.setViewportSize(SMALL);
    await page.goto(LAP);
    await running(page);
    const speed = () => page.locator("[data-speed-value]").textContent().then(Number);
    const seen = () => page.locator(".speed").evaluate((e) => +getComputedStyle(e).opacity);
    await expect.poll(speed).toBe(0);
    await expect.poll(seen).toBe(0);
    let [top, shown] = [0, 0];
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, 1600);
      await page.waitForTimeout(60);
      [top, shown] = [Math.max(top, await speed()), Math.max(shown, await seen())];
    }
    expect(top).toBeGreaterThan(0);
    expect(shown).toBeGreaterThan(0.9);
    expect(top).toBeLessThanOrEqual(360);
    await page.keyboard.press("End");
    await expect.poll(() => page.evaluate(() => window.__lap!.target)).toBe(1);
    await atRest(page);
    await expect.poll(speed).toBe(0);
    await expect.poll(seen).toBe(0);
  });
});
