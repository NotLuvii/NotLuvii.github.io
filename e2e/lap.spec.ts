import { expect, test, type Page } from "@playwright/test";
import { lap, site } from "../src/content";
import { axe } from "./helpers";

/** The lap, with the WebGL checks skipped so it can be tested on browsers with software GL. */
/* force3d: the test browsers draw WebGL in software (no float colour buffers, so the gate would send
   them to the basic page). q=low: these tests check scrolling, the camera and the page, not image
   quality, and software rendering at the low tier is about 2.4× cheaper per frame, which keeps the
   damped camera's timing real when every worker is drawing at once. */
const LAP = "/?force3d&q=low";
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 700;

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

  test("Tab reaches every control in reading order, each on screen and clear of the HUD and the map", async ({ page }) => {
    await page.goto(LAP, { waitUntil: "networkidle" });
    const seen = await tabThrough(page, "Tab", (label, href) => href === "#grid" && label.endsWith(lap.again));
    // The way out comes first.
    expect(seen[0]).toContain(lap.skip);
  });

  test("Shift+Tab goes back through every control, each on screen and clear of the HUD and the map", async ({ page }) => {
    await page.goto(LAP, { waitUntil: "networkidle" });
    await page.locator('a[href="#grid"]', { hasText: lap.again }).focus();
    await tabThrough(page, "Shift+Tab", (label) => label.includes(lap.skip));
  });

  test("on a landscape phone, Tab keeps every control on screen and clear of the HUD and the map", async ({ page }) => {
    test.skip(isPhone(page), "sized here");
    await page.setViewportSize({ width: 915, height: 412 });
    await page.goto(LAP, { waitUntil: "networkidle" });
    await tabThrough(page, "Tab", (label, href) => href === "#grid" && label.endsWith(lap.again));
  });

  test("on tablets and landscape phones, the map never sits on the text", async ({ page }) => {
    test.skip(isPhone(page), "sized here");
    test.slow(); // 63 scroll positions, each drawn by the software renderer
    for (const [width, height] of [[1024, 768], [800, 1100], [915, 412]]) {
      await page.setViewportSize({ width, height });
      await page.goto(LAP);
      await running(page);
      for (const { id } of lap.stops) {
        for (const f of [0.1, 0.5, 0.9]) {
          const over = await page.locator(`#${id}`).evaluate((s: HTMLElement, f) => {
            scrollTo({ top: s.getBoundingClientRect().top + scrollY + f * Math.max(0, s.offsetHeight - innerHeight), behavior: "instant" });
            const map = document.querySelector<HTMLElement>(".map")!;
            // A solid bar hides what scrolls under it, as the HUD does: only a see-through map can sit on text.
            if (getComputedStyle(map).backgroundColor !== "rgba(0, 0, 0, 0)") return [];
            const marks = [...map.querySelectorAll("svg, a")].map((n) => n.getBoundingClientRect());
            const lines: string[] = [];
            const walk = document.createTreeWalker(s.querySelector(".panel")!, NodeFilter.SHOW_TEXT);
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

type Lap = { t: number; target: number; velocity: number; chapter: number; keys: number[]; frames: number; redraw(): void };
const lapState = (page: Page) => page.evaluate(() => {
  const l = (window as unknown as { __lap: Lap }).__lap;
  return { t: l.t, target: l.target, velocity: l.velocity, chapter: l.chapter, keys: l.keys, frames: l.frames };
});
const running = (page: Page) => expect(page.locator("html[data-lap=running]")).toHaveCount(1, { timeout: 15_000 });
/** Waits until the props and then the photos have all arrived (or failed). */
const settled = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.__lap!.photos), { timeout: 20_000 }).toBeGreaterThanOrEqual(0);
/** Waits until the camera has come to rest where the scroll put it. */
const atRest = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0), { timeout: 40_000 }).toBe(true);
/** Scrolls to the middle of a chapter: halfway between its section's top and the next one's (or the end). */
const toMiddle = (page: Page, id: string) =>
  page.evaluate((id) => {
    const tops = [...document.querySelectorAll<HTMLElement>("#track > section.stop")].map((s) => ({ id: s.id, top: s.getBoundingClientRect().top + scrollY }));
    const i = tops.findIndex((s) => s.id === id);
    const end = i + 1 < tops.length ? tops[i + 1].top : document.documentElement.scrollHeight - innerHeight;
    scrollTo(0, (tops[i].top + end) / 2);
  }, id);

/** The canvas's darkest-to-brightest spread and its mean brightness (each 0–765), read in an animation
    frame right after the lap's own render: the lap only draws when something moves, so this asks it to
    redraw, then reads in the same frame, while the frame's drawing buffer is still intact (no
    preserveDrawingBuffer needed). A spread of 0 means a flat colour. */
const canvasStats = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ spread: number; mean: number }>((resolve) => {
        (window as unknown as { __lap: Lap }).__lap.redraw();
        requestAnimationFrame(() => {
          const c = document.createElement("canvas");
          c.width = c.height = 64;
          const ctx = c.getContext("2d")!;
          ctx.drawImage(document.getElementById("gl") as HTMLCanvasElement, 0, 0, 64, 64);
          const d = ctx.getImageData(0, 0, 64, 64).data;
          let lo = 765;
          let hi = 0;
          let sum = 0;
          for (let i = 0; i < d.length; i += 4) {
            const v = d[i] + d[i + 1] + d[i + 2];
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
            sum += v;
          }
          resolve({ spread: hi - lo, mean: sum / (d.length / 4) });
        });
      })
  );
const canvasSpread = async (page: Page) => (await canvasStats(page)).spread;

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

  for (const q of ["low", "med"] as const)
    test(`the world stays within its draw budget at q=${q}`, async ({ page }, info) => {
      test.skip(q === "med" && info.project.name !== "desktop", "the medium tier's caps are for desktops");
      test.slow();
      const cap = q === "low" ? { calls: 60, triangles: 250_000 } : { calls: 90, triangles: 600_000 };
      await page.goto(`/?force3d&q=${q}`);
      await running(page);
      await settled(page);
      const seen: Record<string, { calls: number; triangles: number }> = {};
      for (const { id } of lap.stops) {
        await toMiddle(page, id);
        await atRest(page);
        await canvasStats(page);
        const { calls, triangles } = await page.evaluate(() => window.__lap!.info());
        seen[id] = { calls, triangles };
      }
      for (const [id, r] of Object.entries(seen)) {
        expect(r.calls, `${id}: ${JSON.stringify(seen)}`).toBeLessThanOrEqual(cap.calls);
        expect(r.triangles, `${id}: ${JSON.stringify(seen)}`).toBeLessThanOrEqual(cap.triangles);
      }
    });

  test("a lap down and back leaks nothing", async ({ page }) => {
    test.slow();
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
    test.setTimeout(60_000);
    await page.goto(LAP);
    await running(page);
    const settle = { timeout: 12_000 };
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

  test("losing the WebGL context keeps the text, and rendering comes back", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${LAP}#scam-detection`);
    await running(page);
    // With the whole world in: the props, the photos and every instanced mesh must come back.
    await settled(page);
    const before = await canvasStats(page);
    await page.evaluate(() => {
      const ext = (document.getElementById("gl") as HTMLCanvasElement).getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
      (window as unknown as { __lose: WEBGL_lose_context }).__lose = ext;
      ext.loseContext();
    });
    await page.waitForTimeout(300);
    await expect(page.getByRole("heading", { level: 2, name: "It tells you why." })).toBeVisible();
    await page.evaluate(() => (window as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext());
    await expect.poll(() => canvasSpread(page), { timeout: 5_000 }).toBeGreaterThan(20);
    // The same view as before the loss, give or take a little.
    const after = await canvasStats(page);
    expect(Math.abs(after.mean - before.mean)).toBeLessThan(before.mean * 0.1 + 2);
    expect(errors).toEqual([]);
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

  test("draws only when something moves", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    // The props, then the photos, arriving after the first frame each ask for one redraw: let them settle.
    await expect.poll(() => page.evaluate(() => window.__lap!.photos), { timeout: 20_000 }).toBeGreaterThanOrEqual(0);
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

  test("on a large screen, every chapter's text stays on screen all through its chapter", async ({ page }) => {
    test.skip(isPhone(page), "phones scroll the text with the page");
    await page.goto(LAP);
    await running(page);
    for (const { id } of lap.stops) {
      for (const f of [0.1, 0.5, 0.9]) {
        const visible = await page.locator(`#${id}`).evaluate((s: HTMLElement, f) => {
          const top = s.getBoundingClientRect().top + scrollY;
          scrollTo({ top: top + f * (s.offsetHeight - innerHeight), behavior: "instant" });
          const r = s.querySelector(".panel")!.getBoundingClientRect();
          return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
        }, f);
        expect(visible, `${id} at ${f}`).toBeGreaterThan(200);
      }
    }
  });

  test("on a large screen, text pinned under the HUD never shows through it", async ({ page }) => {
    test.skip(isPhone(page), "phones scroll the text with the page");
    await page.goto(LAP);
    await running(page);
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
    await expect.poll(speed, { timeout: 8_000 }).toBe(0);
  });
});
