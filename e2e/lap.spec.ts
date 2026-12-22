import { expect, test, type Page } from "@playwright/test";
import { checkerCopy, lap, more, site, thread } from "../src/content";
import { chapterAt, globalT } from "../src/lap/chapters";
import { garageSlot, HOLD } from "../src/lap/garages";
import { frameAt, READING, type ToolStop } from "../src/lap/screens";
import { axe } from "./helpers";
import { canvasSpread, canvasStats, lapState, revealed, running, settled } from "./lap-helpers";

/** The lap, with the WebGL checks skipped so it can be tested on browsers with software GL. */
/* force3d: the test browsers draw WebGL in software, and one without float colour buffers would be sent to
   the basic page by the gate. q=low: these tests check scrolling, the camera and the page, not image
   quality, and software rendering at the low tier is about 2.4× cheaper per frame, which keeps the
   damped camera's timing real when every worker is drawing at once. still: time stands still, so frames
   compare exactly and the software renderer isn't kept busy at rest; the tests of the lap's life at rest
   open LIVE. */
const LAP = "/?force3d&q=low&still";
const LIVE = "/?force3d&q=low";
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
const screensIn = (page: Page) => expect.poll(() => page.evaluate(() => window.__lap!.screens() !== null), { timeout: 40_000 }).toBe(true);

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
    }, { timeout: 5_000 }).toBe("ok");
    seen.push(r.label);
    if (last(r.label, r.href)) return seen;
  }
  throw new Error(`never reached the end: ${seen.join(" | ")}`);
}

test.describe("the gate", () => {
  test("reduced motion goes to the basic page, keeping the place", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto("/#resume-analyzer");
    await expect(page).toHaveURL(/\/basic\.html#resume-analyzer$/);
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
    await page.goto("/?force3d#scam-detection");
    await expect(page).toHaveURL(/\/basic\.html#scam-detection$/);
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
    await page.goto(`${LAP}&chapter=scam-detection`);
    await page.getByRole("button", { name: checkerCopy.title }).click();
    const card = page.locator("dialog#try[open] [data-checker]");
    await card.getByRole("button", { name: checkerCopy.sample }).click();
    await expect(card.locator("[data-try-score]")).toHaveText("100");
    await expect(card).toContainText(checkerCopy.levels.high.name);
  });

  test("while the checker is open, the camera holds", async ({ page }) => {
    await page.goto(`${LAP}&chapter=scam-detection`);
    await running(page);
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
    await page.goto(`${LAP}&chapter=scam-detection`);
    await running(page);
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

  test("on tablets and landscape phones, the map never sits on the text", async ({ page }) => {
    test.skip(isPhone(page), "sized here");
    // 84 scroll positions, each drawn by the software renderer: 36 s alone, past 90 s under the full suite.
    test.setTimeout(180_000);
    for (const [width, height] of [[1024, 768], [800, 1100], [915, 412]]) {
      await page.setViewportSize({ width, height });
      await page.goto(LAP);
      await running(page);
      for (const { id } of lap.stops) {
        // Through each stop to its last screen, where the scam detector's checker and the thread line pass.
        for (const f of [0.1, 0.5, 0.9, 1]) {
          const over = await page.locator(`#${id}`).evaluate((s: HTMLElement, f) => {
            scrollTo({ top: s.getBoundingClientRect().top + scrollY + f * Math.max(0, s.offsetHeight - innerHeight), behavior: "instant" });
            const map = document.querySelector<HTMLElement>(".map")!;
            // A solid bar hides what scrolls under it, as the HUD does: only a see-through map can sit on text.
            if (getComputedStyle(map).backgroundColor !== "rgba(0, 0, 0, 0)") return [];
            const marks = [...map.querySelectorAll("svg, a")].map((n) => n.getBoundingClientRect());
            const lines: string[] = [];
            // All of the stop's text: its panel, and the checker and thread line after it.
            const walk = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            for (let n = walk.nextNode(); n; n = walk.nextNode()) {
              if (!n.textContent!.trim()) continue;
              range.selectNodeContents(n);
              for (const r of range.getClientRects()) {
                if (r.width <= 1 || r.height <= 1 || r.bottom < 0 || r.top > innerHeight) continue;
                if (marks.some((m) => r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top)) lines.push(n.textContent!.trim().slice(0, 40));
              }
            }
            return lines;
          }, f);
          expect(over, `${width}×${height}, ${id} at ${f}`).toEqual([]);
        }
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

  test("the props arrive after the first frame and replace their boxes, with no errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.props), { timeout: 15_000 }).toBe("loaded");
    const boxes = await page.evaluate(() => window.__lap!.boxes());
    expect(Object.keys(boxes).length).toBeGreaterThan(10);
    expect(Object.entries(boxes).filter(([, visible]) => visible)).toEqual([]);
    await expect.poll(() => canvasSpread(page)).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });

  test("a prop that can't load leaves its box, and the lap runs on", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/models/tower.glb", (r) => r.fulfill({ status: 404, body: "" }));
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.props), { timeout: 15_000 }).toBe("partial");
    const boxes = await page.evaluate(() => window.__lap!.boxes());
    const visible = Object.entries(boxes).filter(([, v]) => v).map(([name]) => name);
    expect(visible).toEqual([expect.stringMatching(/^landmark:resume-analyzer:/)]);
    await page.evaluate(() => scrollTo(0, 3000));
    await expect.poll(async () => (await lapState(page)).t).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test("photos land on the boards with no errors", async ({ page, request }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const manifest = (await (await request.get("/photos/photos.json")).json()) as unknown[];
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.photos), { timeout: 20_000 }).toBe(manifest.length);
    expect(errors).toEqual([]);
  });

  test("a failed photo leaves the procedural board", async ({ page, request }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const manifest = (await (await request.get("/photos/photos.json")).json()) as { file: string }[];
    await page.route(`**/photos/${manifest[0].file}`, (r) => r.fulfill({ status: 404, body: "" }));
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.photos), { timeout: 20_000 }).toBe(manifest.length - 1);
    expect(errors).toEqual([]);
  });

  test("the scanned surfaces and the night sky in the asphalt arrive, with no errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.surfaces), { timeout: 30_000 }).toBe("loaded");
    expect(await page.evaluate(() => window.__lap!.surfaceMaps())).toEqual(["map", "normalMap", "roughnessMap", "envMap"]);
    // The new materials draw: a scroll's frames go by with no shader errors.
    const a = (await lapState(page)).frames;
    await page.evaluate(() => scrollBy(0, 800));
    await expect.poll(async () => (await lapState(page)).frames).toBeGreaterThan(a + 3);
    expect(errors).toEqual([]);
  });

  test("with the textures blocked, the surfaces stay as they were and the lap keeps drawing", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/textures/**", (r) => r.abort());
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.surfaces), { timeout: 30_000 }).toBe("partial");
    expect(await page.evaluate(() => window.__lap!.surfaceMaps())).toEqual(["map"]);
    const a = (await lapState(page)).frames;
    await page.evaluate(() => scrollBy(0, 800));
    await expect.poll(async () => (await lapState(page)).frames).toBeGreaterThan(a + 3);
    expect(errors).toEqual([]);
  });

  test("the recordings play as their chapters pass", async ({ page, request }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${LAP}#scam-detection`);
    await running(page);
    await settled(page);
    await screensIn(page);
    for (const stop of ["scam-detection", "resume-analyzer"] as const) {
      const w = READING[stop];
      await toLocal(page, stop, (w[0] + w[1]) / 2);
      // Every frame in, and the camera at rest: then the frame shown is the one for where the camera is.
      await expect.poll(async () => { const s = await screen(page, stop); return s && s.loaded === s.frames && s.frames > 0; }, { timeout: 40_000 }).toBe(true);
      // The lap has read the new scroll (scrollTo returns before it does), and come to rest there: until it
      // has, its last rest (the previous tool's reading moment) passes for this one.
      const want = globalT(lap.stops.findIndex((s) => s.id === stop), (w[0] + w[1]) / 2);
      await expect
        .poll(() => page.evaluate((want) => Math.abs(window.__lap!.target - want) < 1e-3 && window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0, want), { timeout: 40_000 })
        .toBe(true);
      const { local } = chapterAt(await page.evaluate(() => window.__lap!.t));
      const s = (await screen(page, stop))!;
      // Whether the lap is still running (its frame loop counts on), and anything it threw.
      const ticks = await page.evaluate(() => new Promise<number>((r) => { const a = window.__lap!.frames; window.__lap!.redraw(); setTimeout(() => r(window.__lap!.frames - a), 500); }));
      expect(Math.abs(s.frame - frameAt(local, w, s.frames)), `${stop}: ${JSON.stringify(s)}; local ${local.toFixed(3)}; frames drawn in 0.5 s after a redraw: ${ticks}; errors: ${errors.join(" | ")}`).toBeLessThanOrEqual(2);
      expect(s.drawn).toBeGreaterThan(0);
    }
    // The bridge at its window's end: the last frame, and the clip's final totals beside it.
    const manifest = (await (await request.get("/sequences/traffic/manifest.json")).json()) as { desktop: { counts: { car: number; bus: number; truck: number }[] } };
    const totals = manifest.desktop.counts.at(-1);
    await toLocal(page, "vehicle-counter", READING["vehicle-counter"][1] + 0.05);
    await expect.poll(async () => (await screen(page, "vehicle-counter"))?.counts, { timeout: 40_000 }).toEqual(totals);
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
    expect(named("resume")).toEqual([]);
    expect(named("traffic")).toEqual([]);
    // At Sector 1: its own recording and the next one's, but not the counter's, two chapters on.
    at = 1;
    await page.evaluate(() => (location.hash = "#scam-detection"));
    await expect.poll(() => named("resume").length, { timeout: 20_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(2000);
    expect(named("traffic")).toEqual([]);
  });

  test("the timing tower lights its rows as Sector 2 passes", async ({ page, request }) => {
    test.slow();
    const { result } = (await (await request.get("/sequences/resume/manifest.json")).json()) as { result: { matched: string[]; missing: string[] } };
    await page.goto(`${LAP}#resume-analyzer`);
    await running(page);
    await settled(page);
    await screensIn(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.tower() !== null), { timeout: 20_000 }).toBe(true);
    const { rows } = (await page.evaluate(() => window.__lap!.tower()))!;
    expect(rows).toEqual([...result.matched.map((skill) => ({ skill, shared: true })), ...result.missing.map((skill) => ({ skill, shared: false }))]);
    const lit = () => page.evaluate(() => window.__lap!.tower()!.lit);
    const w = READING["resume-analyzer"];
    // Before the window: dark. At its end: every row. Back to its start: dark again.
    await toLocal(page, "resume-analyzer", w[0] - 0.08);
    await expect.poll(lit, { timeout: 40_000 }).toBe(0);
    await toLocal(page, "resume-analyzer", w[1] + 0.02);
    await expect.poll(lit, { timeout: 40_000 }).toBe(10);
    await toLocal(page, "resume-analyzer", w[0] - 0.08);
    await expect.poll(lit, { timeout: 40_000 }).toBe(0);
  });

  test("a frame that can't load leaves the screen on the nearest it has", async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // Every third scam frame fails (file numbers start at 001, frame indices at 0).
    const failed = (url: string) => (Number(/\/(\d{3})\.webp$/.exec(url)![1]) - 1) % 3 === 0;
    await page.route("**/sequences/scam/desktop/*.webp", (r) => (failed(r.request().url()) ? r.abort() : r.continue()));
    await page.goto(`${LAP}#scam-detection`);
    await running(page);
    await settled(page);
    await screensIn(page);
    // Where the screen wants frame 21, one of the failed ones.
    const w = READING["scam-detection"];
    await toLocal(page, "scam-detection", w[0] + ((w[1] - w[0]) * 21) / 73);
    await expect.poll(async () => { const s = await screen(page, "scam-detection"); return s ? s.loaded : 0; }, { timeout: 40_000 }).toBe(49);
    await expect.poll(() => page.evaluate(() => window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0), { timeout: 40_000 }).toBe(true);
    const s = (await screen(page, "scam-detection"))!;
    const want = frameAt(chapterAt(await page.evaluate(() => window.__lap!.t)).local, w, 74);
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
      test.setTimeout(180_000);
      const cap = q === "low" ? { calls: 60, triangles: 250_000 } : { calls: 90, triangles: 600_000 };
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
    test.setTimeout(180_000);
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
          .poll(() => page.evaluate((end) => Math.abs(window.__lap!.target - end) < 0.01 && window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0, end), { timeout: 40_000 })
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
    await page.locator("#resume-analyzer").evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY));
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
    expect(s.target).toBeGreaterThan(0.4);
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
    // The loading (props, photos, surfaces) done first, so the camera's frames don't share the CPU with it.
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

  test("the speed trace draws as the reader scrolls on, erases going back, and starts empty on a deep link", async ({ page }) => {
    test.setTimeout(60_000);
    const trace = () => page.evaluate(() => window.__lap!.trace());
    const settle = { timeout: 12_000 };
    await page.goto(LAP);
    await running(page);
    expect(await trace()).toEqual({ head: 0, drawn: 0, pen: 0 });
    await page.evaluate(() => scrollTo(0, 3000));
    await expect.poll(async () => (await trace()).drawn, settle).toBeGreaterThan(0);
    await page.keyboard.press("Home");
    await expect.poll(trace, settle).toEqual({ head: 0, drawn: 0, pen: 0 });
    // A fresh load (the same page with a new #hash would only scroll there, drawing the drive).
    const deep = await page.context().newPage();
    await deep.goto(`${LAP}#vehicle-counter`);
    await running(deep);
    const s = await deep.evaluate(() => window.__lap!.trace());
    expect(s.drawn).toBe(0);
    expect(s.head).toBeGreaterThan(0);
    expect(s.head).toBe(s.pen);
  });

  test("the phone's address bar showing or hiding doesn't move the lap", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(LAP);
    await running(page);
    await page.locator("#resume-analyzer").evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY + (e as HTMLElement).offsetHeight / 2));
    await expect.poll(async () => (await lapState(page)).chapter).toBe(2);
    const before = (await lapState(page)).target;
    await page.setViewportSize({ width: 412, height: 835 });
    await page.waitForTimeout(300);
    const after = await lapState(page);
    expect(after.chapter).toBe(2);
    expect(Math.abs(after.target - before)).toBeLessThan(0.01);
    await ctx.close();
  });

  for (const q of ["low", "med"]) {
  test(`losing the WebGL context keeps the text, and rendering comes back (q=${q})`, async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`/?force3d&still&q=${q}#scam-detection`);
    await running(page);
    // With the whole world in: the props, the photos and every instanced mesh must come back, and at
    // q=med every pass of the look, the depth of field and the streaks included.
    await settled(page);
    if (q === "med")
      await expect
        .poll(() => page.evaluate(() => window.__lap!.look().passes), { timeout: 20_000 })
        .toEqual(["tone", "bloom", "grain", "vignette", "dof", "ca", "warp", "streaks", "dirt"]);
    // The screens too: Sector 1's is in the shot.
    await screensIn(page);
    await expect.poll(async () => (await screen(page, "scam-detection"))?.drawn ?? 0, { timeout: 40_000 }).toBeGreaterThan(0);
    const shown = (await screen(page, "scam-detection"))!;
    await page.evaluate(() => window.__lap!.redraw());
    await page.waitForTimeout(300);
    const before = await canvasStats(page);
    const skyBefore = await page.evaluate(() => window.__lap!.sky());
    expect(skyBefore).not.toBeNull();
    await page.evaluate(() => {
      const ext = (document.getElementById("gl") as HTMLCanvasElement).getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
      (window as unknown as { __lose: WEBGL_lose_context }).__lose = ext;
      ext.loseContext();
    });
    await page.waitForTimeout(300);
    await expect(page.getByRole("heading", { level: 2, name: "It tells you why." })).toBeVisible();
    await page.evaluate(() => (window as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext());
    await expect.poll(() => canvasSpread(page), { timeout: 5_000 }).toBeGreaterThan(20);
    const skyAfter = await page.evaluate(() => window.__lap!.sky());
    // The same view as before the loss, give or take a little.
    const after = await canvasStats(page);
    expect(Math.abs(after.mean - before.mean), JSON.stringify({ before, after })).toBeLessThan(before.mean * 0.1 + 2);
    // The surfaces keep their maps, and the night sky they reflect is made again (it lived only on the GPU).
    expect(await page.evaluate(() => window.__lap!.surfaceMaps())).toEqual(["map", "normalMap", "roughnessMap", "envMap"]);
    expect(skyAfter).not.toBeNull();
    expect(skyAfter).not.toBe(skyBefore);
    // The screens draw their pictures again, at the same frame.
    await expect.poll(async () => (await screen(page, "scam-detection"))!.drawn).toBeGreaterThan(shown.drawn);
    expect((await screen(page, "scam-detection"))!.frame).toBe(shown.frame);
    expect(errors).toEqual([]);
  });
  }

  test("the surfaces arrive with their shaders compiled: the first frame with them compiles none", async ({ page }) => {
    test.slow();
    await page.goto(`/?force3d&still&q=med#scam-detection`);
    await running(page);
    await settled(page);
    expect(await page.evaluate(() => window.__lap!.surfaces)).toBe("loaded");
    await expect.poll(() => page.evaluate(() => window.__lap!.surfaceCompiles), { timeout: 10_000 }).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => window.__lap!.surfaceCompiles)).toBe(0);
  });

  for (const url of [LAP, "/?force3d&q=med&still"]) {
    test(`the first frame compiles no shader (${url})`, async ({ page }) => {
      await page.goto(url);
      await running(page);
      expect(await page.evaluate(() => window.__lap!.firstCompiles)).toBe(0);
    });
  }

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
    await expect.poll(() => page.evaluate(() => window.__lap!.photos), { timeout: 30_000 }).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => window.__lap!.surfaces)).toBe("loading");
    // The photos' own redraw done, nothing moves; past the wait, frames come at rest all the same.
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

  test("?clean hides the HUD and the map, and keeps the text", async ({ page }) => {
    await page.goto(`${LAP}&clean`);
    await running(page);
    for (const sel of [".hud", ".map"]) expect(await page.locator(sel).evaluate((e) => getComputedStyle(e).visibility)).toBe("hidden");
    await expect(page.locator("h1")).toBeVisible();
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
    // Every model, photo and texture is held: none lands, so none asks for a redraw of its own.
    await page.route(/\/(models|photos|textures)\//, async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto(LIVE);
    await running(page);
    await page.waitForTimeout(500);
    const a = (await lapState(page)).frames;
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.__lap!.photos)).toBe(-1);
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
    // The props, the photos and the surfaces, arriving after the first frame, each ask for one redraw:
    // let them settle.
    await settled(page);
    await page.waitForTimeout(300);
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

test.describe("phones open each chapter on the scene", () => {
  const STOPS = lap.stops.map((s) => s.id).filter((id) => id !== "grid");

  test("each chapter opens on the scene, then its words", async ({ page }) => {
    test.skip(!isPhone(page), "the phone layout");
    await page.goto(LAP);
    await running(page);
    for (const id of STOPS) {
      await toLocal(page, id, 0);
      await revealed(page);
      const at = await page.evaluate((id) => {
        const first = document.querySelector(`#${id} .panel`)!.firstElementChild!.getBoundingClientRect();
        const hud = document.querySelector(".hud")!.getBoundingClientRect().bottom;
        const band = [hud, 0.4 * innerHeight];
        // Any panel (and so its scrim) reaching into the band between the HUD and 40% of the screen.
        const covering = [...document.querySelectorAll("#track .panel")].filter((p) => {
          const r = p.getBoundingClientRect();
          return r.bottom > band[0] && r.top < band[1];
        }).length;
        return { first: first.top / innerHeight, covering };
      }, id);
      expect(at.first, `${id}: its first line`).toBeGreaterThan(0.4);
      expect(at.covering, `${id}: scrim over the scene`).toBe(0);
    }
  });

  test("the phone scrim fades at its edges", async ({ page }) => {
    test.skip(!isPhone(page), "the phone layout");
    await page.goto(LAP);
    await running(page);
    await toLocal(page, "scam-detection", 0);
    await revealed(page);
    // The scrim alone, over white: the scene, the bars and the words out of the way.
    await page.addStyleTag({ content: "#gl, .veil, .hud, .map, .panel > * { visibility: hidden !important; } html, body, #track { background: #fff !important; } #track::before { content: none !important; }" });
    const png = (await page.screenshot()).toString("base64");
    const lum = await page.evaluate(async (png) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const c = document.createElement("canvas");
      [c.width, c.height] = [img.width, img.height];
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const s = img.width / innerWidth;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const r = document.querySelector("#scam-detection .panel")!.getBoundingClientRect();
      // Down the right-hand gutter, clear of the text.
      const at = (y: number) => ctx.getImageData(Math.floor((innerWidth - 4) * s), Math.floor(y * s), 1, 1).data[1];
      const bottom = Math.min(r.bottom, innerHeight);
      return { top: at(r.top + 0.75 * rem), middle: at((r.top + 3 * rem + bottom) / 2), visibleBottom: bottom === r.bottom ? at(r.bottom - 0.75 * rem) : -1 };
    }, png);
    expect(lum.top, "the scrim's top edge, against its middle").toBeGreaterThan(lum.middle + 60);
    if (lum.visibleBottom >= 0) expect(lum.visibleBottom, "its bottom edge").toBeGreaterThan(lum.middle + 60);
  });
});

test("on a wide screen, the scrim fades out at its top and bottom", async ({ page }) => {
  test.skip(isPhone(page), "phones have their own fade, above");
  await page.goto(LAP);
  await running(page);
  // The scrims alone, over white, with panels let go of the screen so both edges of one can be seen.
  await page.addStyleTag({ content: "#gl, .veil, .hud, .map, .pins, .panel > *, .thread-line { visibility: hidden !important; } html, body, #track { background: #fff !important; } #track::before { content: none !important; } .panel { position: relative !important; top: 0 !important; }" });
  for (const id of ["scam-detection", "contact"]) {
    for (const edge of ["top", "bottom"] as const) {
      await page.evaluate(([id, edge]) => {
        const r = document.querySelector(`#${id} .panel`)!.getBoundingClientRect();
        scrollTo({ top: scrollY + r[edge as "top" | "bottom"] - innerHeight / 2, behavior: "instant" });
      }, [id, edge]);
      await page.waitForTimeout(200);
      const png = (await page.screenshot()).toString("base64");
      const jump = await page.evaluate(async (png) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const c = document.createElement("canvas");
        [c.width, c.height] = [img.width, img.height];
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0);
        const g = ctx.getImageData(300, 0, 1, img.height).data;
        const rows = Array.from({ length: img.height }, (_, y) => g[y * 4 + 1]);
        return { step: Math.max(...rows.slice(1).map((v, y) => Math.abs(v - rows[y]))), range: Math.max(...rows) - Math.min(...rows) };
      }, png);
      expect(jump.range, `${id}: the ${edge} edge is on the screen`).toBeGreaterThan(100);
      expect(jump.step, `${id}: its ${edge} edge is a fade, not a line`).toBeLessThan(12);
    }
  }
});

test.describe("reveals and the cursor", () => {
  /** Every Web Animation started on the page, recorded as it starts (finished ones leave getAnimations()). */
  const recordAnimations = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { __anims: Animation[] };
      w.__anims = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (this: Element, ...args: Parameters<Element["animate"]>) {
        const a = animate.apply(this, args);
        w.__anims.push(a);
        return a;
      };
    });
  /** Sector 1's first panel: its blocks, their text and opacity, and the reveals started on them. */
  const sector1 = (page: Page) =>
    page.evaluate(() => {
      const panel = document.querySelector("#scam-detection .panel")!;
      const blocks = [...panel.children];
      const anims = (window as unknown as { __anims: Animation[] }).__anims.filter((a) => a.id === "reveal" && panel.contains((a.effect as KeyframeEffect).target));
      return {
        blocks: blocks.length,
        text: blocks.every((b) => (b.textContent ?? "").trim().length > 0 || b.querySelector("img, svg, canvas") !== null),
        opacity: blocks.map((b) => getComputedStyle(b).opacity),
        started: anims.length,
        running: anims.filter((a) => a.playState === "running").length,
        // When the last one ends, on the animations' own clock (ms from its start).
        end: Math.max(0, ...anims.map((a) => Number(a.effect!.getComputedTiming().endTime))),
      };
    });

  test("a chapter's text fades up as it arrives, and is in the page all along", async ({ page }) => {
    test.slow();
    await recordAnimations(page);
    await page.goto(LAP);
    await running(page);
    // Loading the props and surfaces can hold the main thread for seconds under the software renderer, and the
    // fades' clock with it: measure the fades, not the load.
    await settled(page);
    const before = await sector1(page);
    expect(before.blocks).toBeGreaterThan(1);
    expect(before.text).toBe(true);
    expect(before.opacity.every((o) => o === "1")).toBe(true);
    expect(before.started).toBe(0);
    await toLocal(page, "scam-detection", 0.05);
    await expect.poll(async () => (await sector1(page)).started, { timeout: 5_000 }).toBe(before.blocks);
    // Every block's fade is over within 1.5 s of the first starting.
    expect((await sector1(page)).end).toBeLessThanOrEqual(1500);
    await expect.poll(async () => (await sector1(page)).running, { timeout: 10_000 }).toBe(0);
    expect((await sector1(page)).opacity.every((o) => o === "1")).toBe(true);
    // Back to the grid and in again: no second fade.
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(300);
    await toLocal(page, "scam-detection", 0.05);
    await page.waitForTimeout(500);
    expect((await sector1(page)).started).toBe(before.blocks);
  });

  test("the cursor follows the pointer, grows over a link and gives way over the checker's text box", async ({ page }) => {
    test.skip(isPhone(page), "fine pointers only");
    test.slow();
    await page.goto(`${LAP}&chapter=scam-detection`);
    await running(page);
    // Loading can hold the main thread (and the ring with it) for seconds under the software renderer.
    await settled(page);
    const cursor = page.locator(".cursor");
    await expect(cursor).toHaveCount(1);
    // The system's own pointer stays (an enlarged one too, and while loading holds the page): the ring is
    // an accent over it.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).cursor)).not.toBe("none");
    expect(await page.locator(".map a").first().evaluate((a) => getComputedStyle(a).cursor)).toBe("pointer");
    const centre = () => cursor.evaluate((c) => { const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(900, 300);
    await page.mouse.move(1000, 400, { steps: 4 });
    // Within 2 px of the pointer in 2 s, or where it was then.
    let c = await centre();
    for (const until = Date.now() + 2_000; Math.hypot(c.x - 1000, c.y - 400) >= 2 && Date.now() < until; c = await centre()) await page.waitForTimeout(50);
    expect(Math.hypot(c.x - 1000, c.y - 400), `the ring at ${JSON.stringify(c)}`).toBeLessThan(2);
    await page.locator(".map a").first().hover();
    await expect(cursor).toHaveAttribute("data-state", "link");
    await page.locator('[data-opens="try"]').click();
    await expect(page.locator("dialog#try[open]")).toHaveCount(1);
    await expect(cursor).toBeHidden();
    // Once the checker's code is in (it loads as the sheet opens; until then its text box is disabled).
    await expect(page.locator("dialog#try textarea")).toBeEnabled({ timeout: 15_000 });
    expect(await page.locator("dialog#try textarea").evaluate((t) => getComputedStyle(t).cursor)).toBe("text");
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
    await page.goto(`${LAP}&chapter=scam-detection`);
    await running(page);
    await page.locator('[data-opens="try"]').click();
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
    // The warp fades, and the speed trace starts afresh where the camera now is.
    await expect.poll(() => page.evaluate(() => window.__lap!.look().warp), { timeout: 10_000 }).toBe(0);
    expect((await page.evaluate(() => window.__lap!.trace())).drawn).toBe(0);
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
    await page.locator('#grid a.pill[href="#scam-detection"]').click();
    // Once the page has read the scroll, the camera is on its way, not there.
    await expect.poll(() => page.evaluate(() => window.__lap!.target), { timeout: 10_000 }).toBeGreaterThan(0.1);
    const s = await page.evaluate(() => ({ t: window.__lap!.t, target: window.__lap!.target, cuts: window.__lap!.cuts }));
    expect(s.t).toBeLessThan(s.target);
    expect(s.cuts).toBe(0);
  });

  test("three map links in a row make three cuts, and the lap rests after", async ({ page }) => {
    test.slow();
    await page.goto(LAP);
    await running(page);
    await settled(page);
    const ids = ["contact", "resume-analyzer", "pit-lane"];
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
    for (const [hash, id] of [["work", "scam-detection"], ["top", "grid"], ["try", "scam-detection"]] as const) {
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

test.describe("the thread", () => {
  /** Every shown word's box: whether any meets a panel on screen, a line of a chapter's closing sentence
      (the .thread-line after its panels, a gutter wider than them), or another shown word. */
  const clashes = (page: Page) =>
    page.evaluate(() => {
      const meets = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const lines = [...document.querySelectorAll<HTMLElement>("#track .thread-line")].flatMap((p) => {
        const range = document.createRange();
        range.selectNodeContents(p);
        return [...range.getClientRects()];
      });
      const panels = [...document.querySelectorAll<HTMLElement>("#track .panel")].map((p) => p.getBoundingClientRect()).concat(lines).filter((r) => r.bottom > 0 && r.top < innerHeight);
      const words = [...document.querySelectorAll<HTMLElement>(".carried[data-shown]")].map((w) => w.getBoundingClientRect());
      return {
        overText: words.filter((w) => panels.some((r) => meets(w, r))).length,
        overEach: words.filter((w, i) => words.some((o, j) => j !== i && meets(w, o))).length,
      };
    });

  test("the thread carries the phrases into Sector 2 and the skills into Sector 3", async ({ page }) => {
    test.skip(isPhone(page), "the thread's words are for desktops and tablets");
    test.setTimeout(240_000);
    await page.goto(`${LAP}&chapter=scam-detection`);
    await running(page);
    // The last of each: words shown there, or only kept clear of the text (as the chapter's closing sentence
    // scrolls in, some may be hidden).
    const moments: [string, number, string[], boolean, boolean][] = [
      ["scam-detection", 0.75, [...thread.phrases], false, false],
      ["scam-detection", 0.85, [...thread.phrases], false, false],
      ["scam-detection", 0.95, [...thread.phrases], false, true],
      ["resume-analyzer", 0.06, [...thread.skills], false, true],
      ["resume-analyzer", 0.72, [...thread.skills], false, false],
      ["resume-analyzer", 0.85, [...thread.skills], false, false],
      ["resume-analyzer", 0.95, [...thread.skills], false, true],
      ["vehicle-counter", 0.06, thread.skills.map(() => ""), true, true],
    ];
    for (const [id, local, words, box, someShown] of moments) {
      await toLocal(page, id, local);
      // The camera's target is that moment (once the page has read the scroll), and the camera is there.
      const want = globalT(lap.stops.findIndex((s) => s.id === id), local);
      await expect
        .poll(() => page.evaluate((want) => Math.abs(window.__lap!.target - want) < 1e-3 && window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0, want), { timeout: 60_000 })
        .toBe(true);
      await page.waitForTimeout(300);
      const where = `${id} ${local}`;
      expect((await page.evaluate(() => window.__lap!.thread())).map((c) => c.text), where).toEqual(words);
      const carried = await page.evaluate(() => window.__lap!.carried());
      const shown = carried.filter((c) => c.shown);
      if (someShown) expect(shown.length, `${where}: ${JSON.stringify(carried)}`).toBeGreaterThan(0);
      for (const c of shown) {
        expect(words, where).toContain(c.text);
        expect(c.box, where).toBe(box);
      }
      expect(await clashes(page), where).toEqual({ overText: 0, overEach: 0 });
    }
  });

  test("no words while Sector 1's screen is read, or in the pit lane", async ({ page }) => {
    test.skip(isPhone(page), "the thread's words are for desktops and tablets");
    test.slow();
    for (const id of ["scam-detection", "pit-lane"]) {
      await page.goto(`${LAP}&chapter=${id}`);
      await running(page);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => window.__lap!.thread()), id).toEqual([]);
      expect(await page.locator(".carried[data-shown]").count(), id).toBe(0);
    }
  });

  test("no words on phones", async ({ page }) => {
    test.skip(!isPhone(page), "the phone layout");
    test.slow();
    await page.goto(`${LAP}&chapter=resume-analyzer`);
    await running(page);
    await toLocal(page, "resume-analyzer", 0.06);
    // The thread is carrying words here; on a phone none of them shows.
    await expect.poll(() => page.evaluate(() => window.__lap!.thread().length), { timeout: 30_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    await expect(page.locator(".carry")).toHaveCount(1);
    await expect(page.locator(".carry")).toBeHidden();
    expect(await page.locator(".carried[data-shown]").count()).toBe(0);
  });
});

test.describe("the garages' pins", () => {
  const n = more.length;
  /** Moves the camera to garage i's stop and waits for it to come to rest there. */
  async function atGarage(page: Page, i: number) {
    await toLocal(page, "pit-lane", garageSlot(i, n) + HOLD / 2);
    // The camera there (the frame after the scroll sets its target), then at rest.
    await expect.poll(() => page.evaluate((i) => window.__lap!.garage === i && window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0, i), { timeout: 40_000 }).toBe(true);
  }
  /** The shown pins that touch another shown pin. */
  const overEach = (page: Page) =>
    page.evaluate(() => {
      const meets = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const pins = [...document.querySelectorAll<HTMLElement>(".pin[data-shown]")];
      const boxes = pins.map((p) => p.getBoundingClientRect());
      return pins.filter((_, i) => boxes.some((b, j) => j !== i && meets(boxes[i], b))).map((p) => p.textContent);
    });
  /** Every shown pin's box against every panel on screen: the pins that touch one. */
  const overText = (page: Page) =>
    page.evaluate(() => {
      const meets = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const panels = [...document.querySelectorAll<HTMLElement>("#track .panel")].map((p) => p.getBoundingClientRect()).filter((r) => r.bottom > 0 && r.top < innerHeight);
      return [...document.querySelectorAll<HTMLElement>(".pin[data-shown]")].filter((p) => panels.some((r) => meets(p.getBoundingClientRect(), r))).map((p) => p.textContent);
    });

  test("at each garage, its pin shows over it and clear of the text", async ({ page }) => {
    test.skip(isPhone(page), "pins are for desktops and tablets");
    test.setTimeout(240_000);
    await page.goto(`${LAP}&chapter=pit-lane`);
    await running(page);
    for (let i = 0; i < n; i++) {
      await atGarage(page, i);
      const pins = await page.evaluate(() => window.__lap!.pins());
      expect(pins[i], `garage ${i}: ${JSON.stringify(pins)}`).toMatchObject({ name: more[i].title, shown: true });
      expect(await overText(page), `garage ${i}`).toEqual([]);
      expect(await overEach(page), `garage ${i}`).toEqual([]);
    }
  });

  for (const size of [{ width: 1024, height: 768 }, { width: 1280, height: 720 }])
    test(`no pin covers the text at ${size.width} × ${size.height}`, async ({ page }) => {
      test.skip(isPhone(page), "pins are for desktops and tablets");
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      await page.goto(`${LAP}&chapter=pit-lane`);
      await running(page);
      for (const i of [0, Math.floor(n / 2), n - 1]) {
        await atGarage(page, i);
        expect(await overText(page), `garage ${i}`).toEqual([]);
      }
    });

  test("clicking a garage's pin opens its project's sheet, and closing it returns to the list", async ({ page }) => {
    test.skip(isPhone(page), "pins are for desktops and tablets");
    test.slow();
    await page.goto(`${LAP}&chapter=pit-lane`);
    await running(page);
    await atGarage(page, 2);
    const pin = page.locator('[data-pin="2"]');
    await expect(pin).toHaveAttribute("data-shown", "");
    const id = (await pin.getAttribute("data-opens"))!;
    await pin.click();
    await expect(page.locator(`dialog#${id}[open]`)).toHaveCount(1);
    await expect(page.locator(`dialog#${id} h2`)).toHaveText(more[2].title);
    await revealed(page);
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(page.locator(`button.garage[data-opens="${id}"]`)).toBeFocused();
  });

  test("closing a pin's sheet leaves the camera at its garage, where the list scrolls away (1366 × 657)", async ({ page }) => {
    test.skip(isPhone(page), "pins are for desktops and tablets");
    test.slow();
    // A 1366 × 768 laptop's browser window: too short for the panels to hold still (45rem).
    await page.setViewportSize({ width: 1366, height: 657 });
    await page.goto(`${LAP}&chapter=pit-lane`);
    await running(page);
    const i = Math.min(3, n - 1);
    await atGarage(page, i);
    const before = await page.evaluate(() => ({ y: scrollY, target: window.__lap!.target }));
    const pin = page.locator(`[data-pin="${i}"]`);
    await expect(pin).toHaveAttribute("data-shown", "");
    const id = (await pin.getAttribute("data-opens"))!;
    await pin.click();
    await expect(page.locator(`dialog#${id}[open]`)).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => ({ y: scrollY, target: window.__lap!.target }))).toEqual(before);
    expect(await page.evaluate(() => window.__lap!.garage)).toBe(i);
    // Focus is back on the project's button in the list, for the keyboard and screen readers.
    await expect(page.locator(`button.garage[data-opens="${id}"]`)).toBeFocused();
  });

  test("no pins outside the pit lane", async ({ page }) => {
    test.skip(isPhone(page), "pins are for desktops and tablets");
    test.setTimeout(180_000);
    for (const id of ["scam-detection", "resume-analyzer", "contact"]) {
      await page.goto(`${LAP}&chapter=${id}`);
      await running(page);
      await page.waitForTimeout(500);
      expect(await page.locator(".pin[data-shown]").count(), id).toBe(0);
      expect((await page.evaluate(() => window.__lap!.pins())).filter((p) => p.shown), id).toEqual([]);
    }
    // From Sector 3's back straight and over the paddock, the garages are in view, far off or below.
    for (const [id, local] of [["vehicle-counter", 0.08], ["paddock", 0.25]] as const) {
      await page.goto(`${LAP}&chapter=${id}`);
      await running(page);
      await toLocal(page, id, local);
      const want = globalT(lap.stops.findIndex((s) => s.id === id), local);
      await expect
        .poll(() => page.evaluate((want) => Math.abs(window.__lap!.target - want) < 1e-3 && window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0, want), { timeout: 60_000 })
        .toBe(true);
      await page.waitForTimeout(300);
      expect(await page.locator(".pin[data-shown]").count(), `${id} ${local}`).toBe(0);
    }
  });

  test("no pins on phones", async ({ page }) => {
    test.skip(!isPhone(page), "the phone layout");
    await page.goto(`${LAP}&chapter=pit-lane`);
    await running(page);
    await page.waitForTimeout(1000);
    await expect(page.locator(".pins")).toHaveCount(1);
    await expect(page.locator(".pins")).toBeHidden();
    expect(await page.locator(".pin[data-shown]").count()).toBe(0);
  });
});

test.describe("the pit lane's sheets", () => {
  const n = more.length;
  /** Opens the pit lane at its middle and the first project's sheet from its button. */
  async function openFirst(page: Page) {
    await page.goto(`${LAP}&chapter=pit-lane`);
    await running(page);
    const button = page.locator("button.garage").first();
    await button.click();
    const sheet = page.locator("dialog.sheet[open]");
    await expect(sheet).toHaveCount(1);
    return { button, sheet };
  }
  const inSheet = (page: Page) => page.evaluate(() => !!document.activeElement?.closest("dialog.sheet[open]"));

  test("a project's button opens its sheet, and Escape brings focus back", async ({ page }) => {
    const { button, sheet } = await openFirst(page);
    await expect(sheet).toHaveAttribute("id", (await button.getAttribute("data-opens"))!);
    await expect(sheet.locator("h2")).toBeFocused();
    await expect(sheet.locator("h2")).toHaveText(more[0].title);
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

  test("the garage the camera is at is marked in the list", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    const local = garageSlot(3, n) + HOLD / 2;
    await page.evaluate((local) => {
      const tops = [...document.querySelectorAll<HTMLElement>("#track > section.stop")].map((s) => ({ id: s.id, top: s.getBoundingClientRect().top + scrollY }));
      const i = tops.findIndex((s) => s.id === "pit-lane");
      scrollTo({ top: tops[i].top + local * (tops[i + 1].top - tops[i].top), behavior: "instant" });
    }, local);
    // The camera eases there (a long way, slow on the software renderer): the list follows the camera.
    await expect.poll(() => page.evaluate(() => window.__lap!.garage), { timeout: 30_000 }).toBe(3);
    await expect(page.locator('li[data-garage="3"][data-now]')).toHaveCount(1);
    await expect(page.locator("li[data-now]")).toHaveCount(1);
    expect(await page.evaluate(() => window.__lap!.garage)).toBe(3);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await expect.poll(() => page.evaluate(() => window.__lap!.garage), { timeout: 30_000 }).toBe(-1);
    await expect(page.locator("li[data-now]")).toHaveCount(0);
  });

  test("axe passes with a sheet open", async ({ page }) => {
    await openFirst(page);
    await revealed(page);
    expect(await axe(page)).toEqual([]);
  });
});

test.describe("the HUD", () => {
  const marker = (page: Page) =>
    page.locator("[data-map] .map-marker").evaluate((c) => [Number(c.getAttribute("cx")), Number(c.getAttribute("cy"))]);

  test("the counter, the map's marker and its current stop follow the lap", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await expect(page.locator("[data-counter]")).toHaveText("Grid · 1 / 7");
    await expect(page.locator("[data-map] path")).toHaveCount(1);
    const atGrid = await marker(page);
    await page.locator("#resume-analyzer").evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY));
    await expect(page.locator("[data-counter]")).toHaveText("Sector 2 · 3 / 7");
    await expect(page.locator('[data-stop-link="2"]')).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
    await expect.poll(async () => {
      const [x, y] = await marker(page);
      return Math.hypot(x - atGrid[0], y - atGrid[1]);
    }).toBeGreaterThan(10);
  });

  test("the current chapter stands out on the map, phones included", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await page.locator("#resume-analyzer").evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY));
    await expect(page.locator('[data-stop-link="2"]')).toHaveAttribute("aria-current", "step");
    const colour = (i: number) => page.locator(`[data-stop-link="${i}"] .map-n`).evaluate((e) => getComputedStyle(e).color);
    expect(await colour(2)).toBe("rgb(212, 255, 58)");
    expect(await colour(1)).not.toBe("rgb(212, 255, 58)");
    await expect(page.locator('[data-stop-link="2"] .map-n')).toBeVisible();
  });

  test("on a large screen, each panel's text stays on screen all through its share of the chapter", async ({ page }) => {
    test.skip(isPhone(page), "phones scroll the text with the page");
    await page.goto(LAP);
    await running(page);
    // A sweep through every chapter, each scroll a few software-rendered frames: once the loading is done.
    test.slow();
    await settled(page);
    for (const { id } of lap.stops) {
      const n = await page.locator(`#${id} .panel`).count();
      for (let i = 0; i < n; i++) {
        for (const f of [0.1, 0.5, 0.9]) {
          const visible = await page.locator(`#${id}`).evaluate(
            (s: HTMLElement, [i, n, f]) => {
              const top = s.getBoundingClientRect().top + scrollY;
              scrollTo({ top: top + ((i + f) / n) * (s.offsetHeight - innerHeight), behavior: "instant" });
              const r = s.querySelectorAll(".panel")[i].getBoundingClientRect();
              return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
            },
            [i, n, f],
          );
          expect(visible, `${id} panel ${i + 1} of ${n} at ${f}`).toBeGreaterThan(200);
        }
      }
    }
  });

  test("no panel is wider than 36rem", async ({ page }) => {
    test.skip(isPhone(page), "phones run the text the width of the screen");
    await page.goto(LAP);
    await running(page);
    const widths = await page.locator(".panel").evaluateAll((els) => els.map((e) => [e.closest(".stop")!.id, Math.round(e.getBoundingClientRect().width)] as const));
    expect(widths.length).toBeGreaterThanOrEqual(lap.stops.length);
    for (const [id, w] of widths) expect(w, id).toBeLessThanOrEqual(576);
  });

  test("on a large screen, text pinned under the HUD never shows through it", async ({ page }) => {
    test.skip(isPhone(page), "phones scroll the text with the page");
    await page.goto(LAP);
    await running(page);
    // A sweep through every chapter, each scroll a few software-rendered frames: once the loading is done.
    test.slow();
    await settled(page);
    const band = await page.locator(".wordmark").evaluate((w) => {
      const r = w.getBoundingClientRect();
      return { x: Math.ceil(r.right) + 24, y: 0, width: 560, height: Math.floor(r.top + r.height / 2) + 6 };
    });
    for (const { id } of lap.stops) {
      await page.locator(`#${id}`).evaluate((s: HTMLElement) => {
        const top = s.getBoundingClientRect().top + scrollY;
        scrollTo({ top: top + 0.9 * (s.offsetHeight - innerHeight), behavior: "instant" });
      });
      await page.waitForTimeout(100);
      const png = (await page.screenshot({ clip: band })).toString("base64");
      // The brightest pixel in the band beside the name: text showing through would be near-white.
      const brightest = await page.evaluate(async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext("2d")!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let max = 0;
        for (let i = 0; i < d.length; i += 4) max = Math.max(max, (d[i] + d[i + 1] + d[i + 2]) / 3);
        return max;
      }, png);
      expect(brightest, id).toBeLessThan(40);
    }
  });

  test("the map's links take the lap to their chapter", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    await page.locator('[data-stop-link="5"]').click();
    await expect.poll(async () => (await lapState(page)).chapter, { timeout: 3_000 }).toBe(5);
    await expect(page.locator("[data-counter]")).toHaveText("Paddock · 6 / 7");
  });

  test("the speed reads 0 at rest, rises while scrolling, and stays within 0–360", async ({ page }) => {
    // After End the lap flies the rest of the way, at most 0.1 s of it per frame: under the full suite's
    // load the software renderer's frames stretch that settle in wall time.
    test.slow();
    await page.goto(LAP);
    await running(page);
    const speed = () => page.locator("[data-speed-value]").textContent().then(Number);
    await expect.poll(speed).toBe(0);
    let top = 0;
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, 1600);
      await page.waitForTimeout(60);
      top = Math.max(top, await speed());
    }
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThanOrEqual(360);
    await page.keyboard.press("End");
    await expect.poll(speed, { timeout: 20_000 }).toBe(0);
  });
});
