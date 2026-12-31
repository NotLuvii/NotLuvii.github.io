import { chromium, expect, type Page, test } from "@playwright/test";
import { css, pose3, project } from "../src/lap/pages";
import { goTo, PANELS, revealed, running, settled } from "./lap-helpers";

/* The words' pages in depth (src/lap/pages.ts), the liquid behind the pointer (src/lap/look/liquid.ts), and, in a browser
   that can draw a page into a canvas, both in one picture (src/lap/panes.ts). */

const LAP = "/?force3d";
const isPhone = (page: Page) => page.viewportSize()!.width < 768;
const at = (stop: string, beat: number) => PANELS.find((p) => p.stop === stop && p.beat === beat)!.t;
/** The turn of the page on show, and the corners of its words on the screen. */
const page3 = (page: Page) =>
  page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>(".panel[data-on]")!;
    const mover = panel.querySelector<HTMLElement>(".pane") ?? panel.querySelector<HTMLElement>(".page")!;
    const words = panel.querySelector(".words")!.getBoundingClientRect();
    return { transform: getComputedStyle(mover).transform, side: panel.dataset.side!, left: words.left, right: words.right, top: words.top, bottom: words.bottom, margin: document.querySelector(".wordmark")!.getBoundingClientRect().left, w: innerWidth, h: innerHeight };
  });

test("a page of words lies flat to be read, on the header's margin, and all of it on the screen, wherever the pointer is", async ({ page }) => {
  await page.goto(LAP);
  await running(page);
  for (const [stop, beat] of [["f1-simulator", 0], ["f1-simulator", 1], ["pit-lane", 1], ["paddock", 0]] as const) {
    await goTo(page, at(stop, beat));
    await revealed(page);
    if (!isPhone(page)) await page.mouse.move(1200, 200);
    await expect.poll(async () => (await page3(page)).transform, { message: stop }).toBe("none");
    const p = await page3(page);
    if (isPhone(page)) continue;
    if (p.side !== "right") expect(Math.abs(p.left - p.margin), `${stop} ${beat}`).toBeLessThan(2);
    expect(p.left).toBeGreaterThan(8);
    expect(p.right).toBeLessThan(p.w - 8);
    expect(p.top).toBeGreaterThan(40);
    expect(p.bottom).toBeLessThan(p.h - 30);
  }
});

test("on a phone a page comes from the depth along its margin: wherever the scroll stops, its words begin there", async ({ page }) => {
  test.skip(!isPhone(page), "it stands turned on a wide screen");
  await page.goto(LAP);
  await running(page);
  let flying = 0;
  // From a little before it is on show, to where it stands.
  for (let back = 0.024; back >= 0; back -= 0.002) {
    await goTo(page, at("f1-simulator", 0) - back);
    if (!(await page.locator(".panel[data-on] .title").count())) continue;
    const p = await page3(page);
    if (p.transform === "none") continue;
    flying++;
    expect(Math.abs(p.left - p.margin), `${back}`).toBeLessThan(3);
  }
  expect(flying).toBeGreaterThan(0);
});

test("while it is scrolled a page is turned towards the car, and it settles flat", async ({ page }) => {
  test.skip(isPhone(page), "flat there");
  await page.goto(LAP);
  await running(page);
  await goTo(page, at("f1-simulator", 1));
  await revealed(page);
  const seen = await page.evaluate(async () => {
    const all: string[] = [];
    const panel = document.querySelector<HTMLElement>(".panel[data-on]")!;
    // By the clock, not so much a frame, and for ten frames at the least: a slow computer draws few. None counts for
    // more than a tenth of a second, as in the lap.
    const from = performance.now();
    for (let now = from, was = from, n = 0; now - from < 500 || n < 10; was = now, n++) {
      now = await new Promise<number>((r) => requestAnimationFrame(() => r(performance.now())));
      scrollBy({ top: (0.6 * innerHeight * Math.min(100, now - was)) / 1000, behavior: "instant" });
      all.push(getComputedStyle(panel.querySelector<HTMLElement>(".pane") ?? panel.querySelector<HTMLElement>(".page")!).transform);
    }
    return all;
  });
  expect(seen.some((t) => t.startsWith("matrix3d"))).toBe(true);
  await expect.poll(async () => (await page3(page)).transform).toBe("none");
});

test("the browser puts a turned page where the numbers say it is", async ({ page }) => {
  test.skip(isPhone(page), "flat there");
  await page.goto(LAP);
  await running(page);
  await goTo(page, at("f1-simulator", 1));
  await revealed(page);
  await expect.poll(async () => (await page3(page)).transform).toBe("none");
  const pose = pose3("beside", { at: 1, way: 1, speed: 0.5, free: true });
  const seen = await page.evaluate(({ origin, transform }) => {
    const el = document.querySelector<HTMLElement>(".panel[data-on] .title")!;
    const read = () => el.getBoundingClientRect().toJSON() as DOMRect;
    const mover = el.closest<HTMLElement>(".pane") ?? el.closest<HTMLElement>(".page")!;
    Object.assign(mover.style, { transformOrigin: origin, transform });
    const there = read();
    document.documentElement.dataset.flat = "";
    const flat = read();
    delete document.documentElement.dataset.flat;
    const panel = el.closest<HTMLElement>(".panel")!;
    return { there, flat, w: panel.clientWidth, h: panel.clientHeight };
  }, { origin: `${pose.ox * 100}% ${pose.oy * 100}%`, transform: css(pose) });
  const put = (x: number, y: number) => project(pose, x, y, seen.w, seen.h);
  expect(put(seen.flat.left, seen.flat.top)[0]).toBeCloseTo(seen.there.left, 0);
  expect(put(seen.flat.right, seen.flat.top)[0]).toBeCloseTo(seen.there.right, 0);
  // Turned, one end of it stands higher than the other: which one, depends on whether it is over the middle of the screen.
  expect(Math.min(put(seen.flat.left, seen.flat.top)[1], put(seen.flat.right, seen.flat.top)[1])).toBeCloseTo(seen.there.top, 0);
});

test("for someone who asks for less motion during their visit no page is turned, and there is no liquid", async ({ page }) => {
  // Whoever asked before it is given the basic page.
  await page.goto(LAP);
  await running(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const t of [at("f1-simulator", 1), at("f1-simulator", 2)]) {
    await goTo(page, t);
    expect((await page3(page)).transform).toBe("none");
  }
  if (isPhone(page)) return;
  await page.mouse.move(500, 300);
  await page.mouse.move(700, 400, { steps: 5 });
  expect(await page.evaluate(() => window.__lap!.look().liquid)).toBe(false);
});

test("the pointer leaves liquid behind it, on the picture and under the page's words, and it dries", async ({ page }) => {
  test.skip(isPhone(page), "a pointer that hovers");
  test.slow();
  await page.goto(`${LAP}&q=med`);
  await settled(page);
  const wet = () => page.evaluate(() => window.__lap!.look().liquid);
  expect(await wet()).toBe(false);
  await expect(page.locator("html")).toHaveAttribute("data-liquid", "");
  await page.mouse.move(700, 300);
  await page.mouse.move(900, 420, { steps: 8 });
  await expect.poll(wet).toBe(true);
  await expect.poll(wet, { timeout: 30_000 }).toBe(false);
  // Nothing to run on where a sheet is open.
  await goTo(page, at("paddock", 0));
  await page.locator(".panel[data-on] [data-opens]").click();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await expect.poll(wet, { timeout: 30_000 }).toBe(false);
  await page.mouse.move(300, 300, { steps: 4 });
  expect(await wet()).toBe(false);
});

test("the liquid can't be seen itself: on plain white it changes nothing, and over the car it bends the picture", async ({ page }) => {
  test.skip(isPhone(page), "a pointer that hovers");
  test.slow();
  // No grain, so that two pictures of the same thing are the same; and only the picture.
  await page.goto(`${LAP}&q=med&fx=tone,liquid`);
  await settled(page);
  await page.addStyleTag({ content: "body > :not(#gl), body > :not(#gl) * { visibility: hidden !important }" });
  /** The most that any place in the box differs, in the middle of a stroke through it, from the same with no liquid. */
  const apart = async (box: { x: number; y: number; width: number; height: number }) => {
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
    // The car turns to the pointer: it stands where the stroke is first, until both have settled.
    await page.mouse.move(cx, cy);
    await expect.poll(() => page.evaluate(() => window.__lap!.look().liquid), { timeout: 30_000 }).toBe(false);
    await page.waitForTimeout(1200);
    const dry = (await page.screenshot({ clip: box })).toString("base64");
    for (let i = 1; i <= 6; i++) await page.mouse.move(cx + 30 * Math.sin(i), cy + 24 * Math.cos(i));
    expect(await page.evaluate(() => window.__lap!.look().liquid)).toBe(true);
    const wet = (await page.screenshot({ clip: box })).toString("base64");
    return page.evaluate(async (two) => {
      const [a, b] = await Promise.all(two.map(async (data) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await img.decode();
        const x = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d")!;
        x.drawImage(img, 0, 0);
        return x.getImageData(0, 0, img.width, img.height).data;
      }));
      return a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);
    }, [dry, wet]);
  };
  await goTo(page, at("paddock", 0));
  const { width, height } = page.viewportSize()!;
  expect(await apart({ x: width * 0.04, y: height * 0.82, width: 160, height: 110 })).toBeLessThanOrEqual(6);
  await goTo(page, at("lap-delta", 0));
  expect(await apart({ x: width * 0.42, y: height * 0.42, width: 220, height: 160 })).toBeGreaterThan(40);
});

test.describe("where the browser can draw a page into a canvas", () => {
  test("the picture shows the words itself, and they are still pressed, focused, found and read as the page's own", async ({ baseURL }, info) => {
    test.skip(info.project.name !== "desktop", "a mouse on a wide screen");
    test.slow();
    // The browser that comes with Playwright can't yet: the installed Chrome or Edge, if it can.
    let browser;
    for (const channel of ["chrome", "msedge"]) browser ??= await chromium.launch({ channel }).catch(() => undefined);
    test.skip(!browser, "no Chrome or Edge here");
    try {
      const page = await browser!.newPage({ viewport: { width: 1440, height: 900 }, baseURL });
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${LAP}&q=med`);
      const can = await page.evaluate(() => "requestPaint" in HTMLCanvasElement.prototype && "drawElementImage" in CanvasRenderingContext2D.prototype);
      test.skip(!can, "this one can't yet");
      await settled(page);
      await goTo(page, at("lap-delta", 1));
      const drawn = page.locator(".panel[data-on][data-drawn]");
      // It goes over while it isn't seen: from one panel to the next, by then.
      await expect(async () => {
        await goTo(page, at("f1-simulator", 0));
        await goTo(page, at("f1-simulator", 1));
        await expect(drawn).toHaveCount(1, { timeout: 2_000 });
      }).toPass({ timeout: 40_000 });
      await revealed(page);
      expect(await drawn.locator(".pane").evaluate((c) => getComputedStyle(c).opacity)).toBe("0");
      // What it says is in the page as before.
      await expect(page.getByRole("heading", { name: "It runs the race a thousand times." })).toHaveCount(1);
      expect(await page.evaluate(() => (window as unknown as { find(s: string): boolean }).find("a thousand times"))).toBe(true);
      // The picture has light words where the page says they are, and not where they aren't.
      const light = (sel: string) =>
        page.evaluate((sel) => {
          const r = document.querySelector(`.panel[data-on] ${sel}`)!.getBoundingClientRect();
          const gl = document.getElementById("gl") as HTMLCanvasElement;
          return new Promise<number>((done) => {
            window.__lap!.redraw();
            requestAnimationFrame(() => {
              const c = document.createElement("canvas");
              const k = gl.width / innerWidth;
              [c.width, c.height] = [Math.round(r.width), Math.round(r.height)];
              const x = c.getContext("2d")!;
              x.drawImage(gl, r.left * k, r.top * k, r.width * k, r.height * k, 0, 0, c.width, c.height);
              const d = x.getImageData(0, 0, c.width, c.height).data;
              let n = 0;
              for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 2] > 170) n++;
              done(n / (d.length / 4));
            });
          });
        }, sel);
      // (Read in a frame the lap didn't draw, the canvas is empty.)
      await expect.poll(() => light(".title"), { timeout: 15_000 }).toBeGreaterThan(0.12);
      // Its button is pressed where it is seen, and by the keyboard.
      await goTo(page, at("paddock", 0));
      await revealed(page);
      const button = page.locator(".panel[data-on] [data-opens]");
      await button.click();
      await expect(page.locator("dialog[open]")).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(button).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("dialog[open]")).toHaveCount(1);
      await page.keyboard.press("Escape");
      expect(errors).toEqual([]);
    } finally {
      await browser!.close();
    }
  });
});

test("the trail ripples: a click's rings go out to where the pointer never was, later the further, and the water comes to rest", async ({ page }) => {
  test.skip(isPhone(page), "a pointer that hovers");
  test.slow();
  await page.goto(`${LAP}&q=med&fx=tone,liquid`);
  await settled(page);
  await page.mouse.move(720, 400);
  await expect.poll(() => page.evaluate(() => window.__lap!.look().liquid), { timeout: 30_000 }).toBe(false);
  // Pressed and held: let go, it would open what is there.
  await page.mouse.down();
  // Frame by frame: when the ring comes by each place, and how high it stands there. In heights of the window from the pointer, all round it.
  const { came, most, last } = await page.evaluate(async () => {
    const L = window.__lap!;
    const places = [[0.06, 0], [0.15, 0], [0, 0.15], [-0.15, 0], [0, -0.15]];
    const came = places.map(() => Infinity);
    const most = places.map(() => 0);
    let [last, water] = [1, 0];
    for (let frame = 0; !frame || water < 3; frame++) {
      await new Promise(requestAnimationFrame);
      water = L.look().liquid || frame < 10 ? 0 : water + 1;
      last = 0;
      places.forEach(([x, y], i) => {
        const h = Math.abs(L.water((720 + x * innerHeight) / innerWidth, (400 + y * innerHeight) / innerHeight));
        most[i] = Math.max(most[i], h);
        last = Math.max(last, h);
        if (h > 0.02) came[i] = Math.min(came[i], frame);
      });
    }
    return { came, most, last };
  });
  const seen = JSON.stringify({ came, most, last });
  // A ring, not a splash to one side: it comes to all four places about as far off, and to the near one first.
  for (const m of most) expect(m, seen).toBeGreaterThan(0.02);
  for (const c of came.slice(1)) {
    expect(c, seen).toBeGreaterThan(came[0]);
    expect(Math.abs(c - came[1]), seen).toBeLessThanOrEqual(3);
  }
  expect(last, seen).toBe(0);
});
