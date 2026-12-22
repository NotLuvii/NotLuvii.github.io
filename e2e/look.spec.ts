import { expect, test, type Page } from "@playwright/test";
import { lap } from "../src/content";
import { globalT, type StopId } from "../src/lap/chapters";
import { canvasStats, revealed, running, settled } from "./lap-helpers";

/* The look: the post-processing chain behind the lap (spec 6.4). These run at q=med, where every pass
   is on, unless a test says otherwise. */
/** At q=med, with time held still (?still) so frames compare exactly; the tests of life at rest open live. */
const MED = "/?force3d&q=med&still";
const look = (page: Page) => page.evaluate(() => window.__lap!.look());

/** The signal colour's hue, in degrees: #d4ff3a. */
const SIGNAL_HUE = 73.1;

type FrameRead = { chapter: number; mean: number; rgb: [number, number, number]; hue: number; n: number; brightest: [number, number]; windows: number[] };
/** Jumps the camera to keyframe `k`, redraws, and reads the canvas at full size in the same frame: the
    chapter it's in, its mean brightness (0–1) and mean colour, the median hue of its saturated bright pixels (S > 0.5,
    V > 0.6: the racing line, the start lights) and how many there are, the brightest of those, and the
    mean brightness of each square window asked for ([x, y, radius]). */
const frame = (page: Page, k: number, windows: [number, number, number][] = [], above = 1) =>
  page.evaluate(
    ([k, windows, above]) =>
      new Promise<FrameRead>((resolve) => {
        window.__lap!.jump(k);
        window.__lap!.redraw();
        requestAnimationFrame(() => {
          const gl = document.getElementById("gl") as HTMLCanvasElement;
          const c = document.createElement("canvas");
          c.width = gl.width;
          c.height = gl.height;
          const ctx = c.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(gl, 0, 0);
          const { data: d, width: W, height: H } = ctx.getImageData(0, 0, c.width, c.height);
          let sum = 0;
          const rgb: [number, number, number] = [0, 0, 0];
          let best = -1;
          let bx = 0;
          let by = 0;
          const hues: number[] = [];
          for (let i = 0, px = 0; i < d.length; i += 4, px++) {
            const r = d[i] / 255;
            const g = d[i + 1] / 255;
            const b = d[i + 2] / 255;
            sum += (r + g + b) / 3;
            rgb[0] += r;
            rgb[1] += g;
            rgb[2] += b;
            const mx = Math.max(r, g, b);
            const mn = Math.min(r, g, b);
            if (mx > 0.6 && (mx - mn) / mx > 0.5) {
              let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
              h *= 60;
              hues.push(h < 0 ? h + 360 : h);
              if (mx > best && px < W * H * above) [best, bx, by] = [mx, px % W, Math.floor(px / W)];
            }
          }
          hues.sort((a, b) => a - b);
          const win = ([cx, cy, r]: [number, number, number]) => {
            let s = 0;
            let n = 0;
            for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++)
              for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) {
                const i = (y * W + x) * 4;
                s += (d[i] + d[i + 1] + d[i + 2]) / 765;
                n++;
              }
            return s / n;
          };
          resolve({
            chapter: window.__lap!.chapter,
            mean: sum / (W * H),
            rgb: rgb.map((v) => v / (W * H)) as [number, number, number],
            hue: hues.length ? hues[hues.length >> 1] : NaN,
            n: hues.length,
            brightest: [bx, by],
            windows: windows.map(win),
          });
        });
      }),
    [k, windows, above] as const,
  );

/** Opens the lap with these passes, everything loaded. */
async function open(page: Page, query: string, { live = false } = {}) {
  await page.goto(`/?force3d${live ? "" : "&still"}${query}`);
  await running(page);
  await settled(page);
}

/** For each chapter, the keyframe where the racing line fills most of the frame (the camera looks away
    from it at some moments, to frame a landmark or the garages), with that frame's reading. */
async function lineMoments(page: Page) {
  const keys = await page.evaluate(() => window.__lap!.keys.length);
  const best = new Map<number, FrameRead & { k: number }>();
  for (let k = 0; k < keys; k++) {
    const f = await frame(page, k);
    if (!best.has(f.chapter) || f.n > best.get(f.chapter)!.n) best.set(f.chapter, { ...f, k });
  }
  return best;
}

test.describe("the look", () => {
  test("the lap draws through the pass chain", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(MED);
    await running(page);
    expect((await look(page)).passes[0]).toBe("tone");
    await expect.poll(async () => (await canvasStats(page)).spread).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });

  test("?fx=none draws straight to the screen", async ({ page }) => {
    await page.goto(`${MED}&fx=none`);
    await running(page);
    expect((await look(page)).passes).toEqual([]);
    await expect.poll(async () => (await canvasStats(page)).spread).toBeGreaterThan(20);
  });

  test("a GPU without half-float targets gets the plain lap, and one warning", async ({ page }) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "warning" && warnings.push(m.text()));
    await page.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype as unknown as { getExtension(name: string): unknown };
      const get = proto.getExtension;
      proto.getExtension = function (this: unknown, name: string) {
        return name === "EXT_color_buffer_float" || name === "EXT_color_buffer_half_float" ? null : get.call(this, name);
      };
    });
    await page.goto(MED);
    await running(page);
    expect((await look(page)).passes).toEqual([]);
    await expect.poll(async () => (await canvasStats(page)).spread).toBeGreaterThan(20);
    expect(warnings.filter((w) => /half-float/i.test(w))).toHaveLength(1);
    await expect(page.locator(`#${lap.stops[0].id} h1`)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("the racing line glows", async ({ page }) => {
    test.slow();
    await open(page, "&q=med&fx=tone");
    const { k } = (await lineMoments(page)).get(1)!; // scam-detection
    const plain = await frame(page, k);
    expect(plain.n, "line pixels").toBeGreaterThan(50);
    // Of four 9×9 windows 14 px off the line's brightest pixel, the darkest is off the line: bloom lights it.
    const [x, y] = plain.brightest;
    const around: [number, number, number][] = [[x + 14, y, 4], [x - 14, y, 4], [x, y + 14, 4], [x, y - 14, 4]];
    const before = (await frame(page, k, around)).windows;
    const off = before.indexOf(Math.min(...before));
    await open(page, "&q=med&fx=tone,bloom");
    const bloomed = await frame(page, k, [around[off]]);
    expect(bloomed.mean).toBeGreaterThan(plain.mean * 1.02);
    expect(bloomed.windows[0]).toBeGreaterThan(before[off] + 0.01);
  });

  test("the racing line stays the signal colour in every chapter", async ({ page }) => {
    test.slow();
    await open(page, "&q=med");
    const moments = await lineMoments(page);
    const seen = JSON.stringify(Object.fromEntries([...moments].map(([c, f]) => [lap.stops[c].id, { k: f.k, n: f.n, hue: Math.round(f.hue * 10) / 10 }])));
    expect(moments.size, seen).toBe(lap.stops.length);
    for (const [c, { n, hue }] of moments) {
      expect(n, `${lap.stops[c].id}: ${seen}`).toBeGreaterThan(50);
      expect(Math.abs(hue - SIGNAL_HUE), `${lap.stops[c].id}: ${seen}`).toBeLessThanOrEqual(12);
    }
  });

  test("grain is fine, and alive at rest", async ({ page }) => {
    // It loads the lap at med twice, each time until its loading settles: under the software renderer that
    // is most of 30 s.
    test.slow();
    await open(page, "&q=med", { live: true });
    await frame(page, 1);
    // At rest the lap still draws, at a film's pace, so the grain lives: once its loading has settled.
    await settled(page);
    const before = await page.evaluate(() => window.__lap!.frames);
    await expect.poll(() => page.evaluate(() => window.__lap!.frames), { timeout: 5_000 }).toBeGreaterThan(before);
    // Two frames drawn at the same pose, with time held still so only the grain can differ: it differs,
    // finely (grain, not snow).
    await open(page, "&q=med");
    await frame(page, 1);
    const share = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const read = () => {
            const gl = document.getElementById("gl") as HTMLCanvasElement;
            const c = document.createElement("canvas");
            c.width = gl.width;
            c.height = gl.height;
            const ctx = c.getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(gl, 0, 0);
            return ctx.getImageData(0, 0, c.width, c.height).data;
          };
          window.__lap!.redraw();
          requestAnimationFrame(() => {
            const a = read();
            window.__lap!.redraw();
            requestAnimationFrame(() => {
              const b = read();
              let n = 0;
              for (let i = 0; i < a.length; i += 4)
                if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 3) n++;
              resolve(n / (a.length / 4));
            });
          });
        }),
    );
    expect(share).toBeGreaterThan(0.02);
    expect(share).toBeLessThan(0.4);
  });

  /** Two frames the lap drew at rest, `gap` ms apart, as the share of pixels that differ. */
  const restingChange = (page: Page, gap: number) =>
    page.evaluate(
      (gap) =>
        new Promise<number>((resolve) => {
          const read = () => {
            const gl = document.getElementById("gl") as HTMLCanvasElement;
            const c = document.createElement("canvas");
            c.width = gl.width;
            c.height = gl.height;
            const ctx = c.getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(gl, 0, 0);
            return ctx.getImageData(0, 0, c.width, c.height).data;
          };
          // Read just after a frame the lap drew (its own rAF callback runs before this one).
          const next = (then: (d: Uint8ClampedArray) => void) => {
            window.__lap!.redraw();
            requestAnimationFrame(() => then(read()));
          };
          next((a) =>
            setTimeout(
              () =>
                next((b) => {
                  let n = 0;
                  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
                  resolve(n / (a.length / 4));
                }),
              gap,
            ),
          );
        }),
      gap,
    );

  test("at rest the world itself moves, and ?still stops it", async ({ page }) => {
    // No passes: no grain or dither, so only the world (dust, mist, sky, lamps, breathing) can differ.
    await open(page, "&q=low&fx=none", { live: true });
    expect(await restingChange(page, 500)).toBeGreaterThan(0.001);
    await open(page, "&q=low&fx=none");
    expect(await restingChange(page, 500)).toBe(0);
  });

  test("the vignette darkens the corners", async ({ page }) => {
    test.slow();
    /** The mean brightness (0–1) of each corner 64×64 patch and of the centre one. */
    const patches = async (k: number) => {
      const W = await page.evaluate(() => (document.getElementById("gl") as HTMLCanvasElement).width);
      const H = await page.evaluate(() => (document.getElementById("gl") as HTMLCanvasElement).height);
      const corners: [number, number, number][] = [[32, 32, 32], [W - 33, 32, 32], [32, H - 33, 32], [W - 33, H - 33, 32]];
      const f = await frame(page, k, [...corners, [W >> 1, H >> 1, 32]]);
      return { corners: f.windows.slice(0, 4), centre: f.windows[4] };
    };
    await open(page, "&q=med&fx=tone,bloom");
    const keys = await page.evaluate(() => window.__lap!.keys.length);
    const grid: number[] = [];
    for (let k = 0; k < keys && (await frame(page, k)).chapter === 0; k++) grid.push(k);
    const k = grid[grid.length >> 1]; // the middle of the grid chapter
    const plain = await patches(k);
    await open(page, "&q=med&fx=tone,bloom,vignette");
    const vignetted = await patches(k);
    // The vignette is a lens's falloff, in light before tone mapping: a highlight already at the top of the
    // tone curve (the racing line can fill a corner on a phone) barely dims, as on film. Every other corner
    // darkens by at least a tenth, and there are at least two of them.
    const ordinary = plain.corners.map((v, i) => [v, vignetted.corners[i]]).filter(([v]) => v < 0.5);
    expect(ordinary.length, JSON.stringify({ plain, vignetted })).toBeGreaterThanOrEqual(2);
    for (const [before, after] of ordinary) expect(after, JSON.stringify({ plain, vignetted })).toBeLessThan(before * 0.9);
    expect(Math.abs(vignetted.centre - plain.centre)).toBeLessThanOrEqual(plain.centre * 0.03);
  });

  test("depth of field arrives after the first frame on med, never on low", async ({ page }) => {
    // The whole lap loads twice, in software.
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await open(page, "&q=med");
    await expect.poll(async () => (await look(page)).passes, { timeout: 20_000 }).toContain("dof");
    // (The streaks and the dirt may have arrived after it, too.)
    expect((await look(page)).passes.filter((n) => n !== "streaks" && n !== "dirt")).toEqual(["tone", "bloom", "grain", "vignette", "dof", "ca", "warp"]);
    expect((await canvasStats(page)).spread).toBeGreaterThan(20);
    await open(page, "&q=low");
    await page.waitForTimeout(1000);
    expect((await look(page)).passes).not.toContain("dof");
    expect(errors).toEqual([]);
  });

  test("depth of field softens the opening shot", async ({ page }) => {
    test.slow();
    /** Detail: the share of neighbouring pixel pairs (across and down) more than 6 levels apart. */
    const detail = () =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            window.__lap!.jump(0);
            window.__lap!.redraw();
            requestAnimationFrame(() => {
              const gl = document.getElementById("gl") as HTMLCanvasElement;
              const c = document.createElement("canvas");
              c.width = gl.width;
              c.height = gl.height;
              const ctx = c.getContext("2d", { willReadFrequently: true })!;
              ctx.drawImage(gl, 0, 0);
              const { data: d, width: W, height: H } = ctx.getImageData(0, 0, c.width, c.height);
              const lum = (x: number, y: number) => {
                const i = (y * W + x) * 4;
                return d[i] + d[i + 1] + d[i + 2];
              };
              let n = 0;
              let all = 0;
              for (let y = 0; y < H - 1; y++)
                for (let x = 0; x < W - 1; x++) {
                  const v = lum(x, y);
                  if (Math.abs(v - lum(x + 1, y)) > 18) n++;
                  if (Math.abs(v - lum(x, y + 1)) > 18) n++;
                  all += 2;
                }
              resolve(n / all);
            });
          }),
      );
    await open(page, "&q=med&fx=tone,bloom");
    const sharp = await detail();
    await open(page, "&q=med&fx=tone,bloom,dof");
    await expect.poll(async () => (await look(page)).passes, { timeout: 20_000 }).toContain("dof");
    const soft = await detail();
    expect(soft, JSON.stringify({ sharp, soft })).toBeLessThan(sharp * 0.8);
  });

  /** Records the strongest warp the lap reports on any animation frame, from the page's first script. */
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

  test("crossing a line at speed warps, then the lap rests", async ({ page }) => {
    // Two settles at q=med under the software renderer: about 1.6 frames a second, and the camera's
    // smoothing steps at most a tenth of a second a frame, so each settle takes 20 s or more.
    test.setTimeout(180_000);
    await recordWarp(page);
    await open(page, "&q=med");
    // Near the end of the grid, at rest.
    await page.evaluate(() => {
      const next = document.getElementById("scam-detection")!.getBoundingClientRect().top + scrollY;
      scrollTo({ top: next - innerHeight * 0.3, behavior: "instant" });
    });
    await expect.poll(() => page.evaluate(() => window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0), { timeout: 60_000 }).toBe(true);
    expect(await maxWarp(page)).toBe(0);
    // Then a quick flick over the line.
    await page.evaluate(() => {
      const next = document.getElementById("scam-detection")!.getBoundingClientRect().top + scrollY;
      scrollTo({ top: next + innerHeight * 0.6, behavior: "instant" });
    });
    await expect.poll(() => maxWarp(page), { timeout: 10_000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await look(page)).warp, { timeout: 5_000 }).toBe(0);
    await expect.poll(() => page.evaluate(() => window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0), { timeout: 60_000 }).toBe(true);
    // At rest, the warp stays gone.
    await page.waitForTimeout(1000);
    expect((await look(page)).warp).toBe(0);
  });

  test("a deep link never warps", async ({ page }) => {
    await recordWarp(page);
    await page.goto("/?force3d&still&q=med#vehicle-counter");
    await running(page);
    await settled(page);
    await page.waitForTimeout(1000);
    expect(await maxWarp(page)).toBe(0);
    expect(await page.evaluate(() => window.__lap!.chapter)).toBe(lap.stops.findIndex((s) => s.id === "vehicle-counter"));
  });

  test("streaks and dirt arrive after the first frame on med, never on low", async ({ page }) => {
    // The whole lap loads twice, in software.
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await open(page, "&q=med");
    await expect.poll(async () => (await look(page)).passes, { timeout: 20_000 }).toEqual(["tone", "bloom", "grain", "vignette", "dof", "ca", "warp", "streaks", "dirt"]);
    expect((await canvasStats(page)).spread).toBeGreaterThan(20);
    await open(page, "&q=low");
    await page.waitForTimeout(1000);
    const passes = (await look(page)).passes;
    expect(passes).not.toContain("streaks");
    expect(passes).not.toContain("dirt");
    expect(errors).toEqual([]);
  });

  test("the start lights streak sideways", async ({ page }) => {
    test.slow();
    // The opening shot looks up the grid at the start gantry: its lamps are the brightest light in the top
    // half of the frame (the racing line below can be as bright). The depth of field is on, as a visitor
    // sees it: it softens the lamps, and the streaks must still come from them.
    await open(page, "&q=med&fx=tone,bloom,dof");
    await expect.poll(async () => (await look(page)).passes, { timeout: 20_000 }).toContain("dof");
    const H = await page.evaluate(() => (document.getElementById("gl") as HTMLCanvasElement).height);
    const plain = await frame(page, 0, [], 0.55);
    const [x, y] = plain.brightest;
    expect(y, "a lamp in the top half").toBeGreaterThan(0);
    const d = Math.round(80 * (H / 900));
    const probes: [number, number, number][] = [[x + d, y, 3], [x - d, y, 3], [x, y - d, 3]];
    const before = (await frame(page, 0, probes)).windows;
    await open(page, "&q=med&fx=tone,bloom,dof,streaks");
    await expect.poll(async () => (await look(page)).passes, { timeout: 20_000 }).toEqual(["tone", "bloom", "dof", "streaks"]);
    const after = (await frame(page, 0, probes)).windows;
    const side = Math.max(after[0] - before[0], after[1] - before[1]);
    expect(side, JSON.stringify({ before, after })).toBeGreaterThan(0.01);
    expect(Math.abs(after[2] - before[2]), JSON.stringify({ before, after })).toBeLessThanOrEqual(Math.max(before[2] * 0.03, 2 / 255));
  });

  test("each chapter has its own colour", async ({ page }) => {
    test.slow();
    await open(page, "&q=med");
    const keys = await page.evaluate(() => window.__lap!.keys);
    const nearest = (t: number) => keys.reduce((best, v, k) => (Math.abs(v - t) < Math.abs(keys[best] - t) ? k : best), 0);
    const middle = async (id: StopId) => {
      const f = await frame(page, nearest(globalT(lap.stops.findIndex((s) => s.id === id), 0.5)));
      return { ...f, look: await look(page) };
    };
    const cool = await middle("scam-detection");
    const sodium = await middle("vehicle-counter");
    // At a chapter's middle its own grade holds all but a sliver: the blend to its neighbours starts there.
    const own = (l: { from: string; to: string; blend: number }, id: StopId) =>
      (l.from === id && l.blend < 0.02) || (l.to === id && l.blend > 0.98);
    expect(own(cool.look, "scam-detection"), JSON.stringify(cool.look)).toBe(true);
    expect(own(sodium.look, "vehicle-counter"), JSON.stringify(sodium.look)).toBe(true);
    const warmth = (f: FrameRead) => f.rgb[0] / f.rgb[2];
    expect(warmth(sodium), JSON.stringify({ cool: cool.rgb, sodium: sodium.rgb })).toBeGreaterThan(warmth(cool) * 1.1);
  });

  /* WCAG 2.1 AA over a moving scene: each run of text against the brightest of what's behind it. */
  type Block = { text: string; rects: [number, number, number, number][]; color: [number, number, number, number]; opacity: number; large: boolean };
  type Reading = Block & { ratio: number; behind: [number, number, number]; through: number };

  /** Every run of text on screen now (in the scroll track, the HUD and the map): its line boxes, its own
      colour (alpha times every ancestor's opacity), the ancestors' opacity alone, and whether it counts as
      large text. The track's text is cut to the band between the HUD and, on phones, the map's bar: what
      scrolls under those solid bars is out of sight, like text under any page's fixed header. */
  const textBlocks = (page: Page) =>
    page.evaluate(() => {
      const out: Block[] = [];
      const hudBottom = document.querySelector(".hud")!.getBoundingClientRect().bottom;
      const map = document.querySelector(".map")!;
      const bar = getComputedStyle(map).backgroundColor !== "rgba(0, 0, 0, 0)" ? map.getBoundingClientRect().top : innerHeight;
      for (const root of document.querySelectorAll("#track, .hud, .map")) {
        const [top, bottom] = root.id === "track" ? [hudBottom, bar] : [0, innerHeight];
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          const text = (node.textContent ?? "").trim();
          const el = node.parentElement!;
          if (!text || el.closest("svg, script, style")) continue;
          const cs = getComputedStyle(el);
          if (cs.visibility === "hidden") continue;
          // Text for screen readers only: clipped to a pixel, so no one sees it.
          let hidden = false;
          for (let a: Element | null = el; a && !hidden; a = a.parentElement) {
            const as = getComputedStyle(a);
            const r = a.getBoundingClientRect();
            hidden = (as.overflow === "hidden" || as.clipPath !== "none" || as.clip !== "auto") && (r.width < 2 || r.height < 2);
          }
          if (hidden) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const rects = [...range.getClientRects()]
            .map((r) => [Math.max(0, r.left), Math.max(top, r.top), Math.min(innerWidth, r.right), Math.min(bottom, r.bottom)] as [number, number, number, number])
            .filter(([x0, y0, x1, y1]) => x1 - x0 >= 4 && y1 - y0 >= 4);
          if (!rects.length) continue;
          let opacity = 1;
          for (let a: Element | null = el; a; a = a.parentElement) opacity *= Number(getComputedStyle(a).opacity);
          const m = cs.color.match(/[\d.]+/g)!.map(Number);
          const px = parseFloat(cs.fontSize);
          out.push({ text: text.slice(0, 40), rects, color: [m[0], m[1], m[2], (m[3] ?? 1) * opacity], opacity, large: px >= 24 || (Number(cs.fontWeight) >= 700 && px >= 18.66) });
        }
      }
      return out;
    });

  /** Measures each run's contrast against the 98th-percentile brightest pixel behind it, from a shot with
      every word and underline made transparent (text with alpha is blended over that pixel first). Anything
      painted over the text (a wash, a bar) darkens the text as well as what's behind it, which that shot
      can't see; so two more shots draw every word in thick strokes, once white and once black, and the
      largest difference within a run's boxes is how much of its own light reaches the screen ("through",
      1 when nothing covers it). The text is darkened by what covers it, treated as the scrim's near-black,
      before its contrast is taken. */
  async function contrasts(page: Page): Promise<Reading[]> {
    const blocks = await textBlocks(page);
    const shot = async (css: string) => {
      const tag = await page.addStyleTag({ content: `#track *, .hud *, .map * { ${css} text-shadow: none !important; text-decoration-color: transparent !important; }` });
      const png = (await page.screenshot()).toString("base64");
      await tag.evaluate((el) => (el as Element).remove());
      return png;
    };
    const paint = (c: string) => `color: ${c} !important; -webkit-text-fill-color: ${c} !important; -webkit-text-stroke: 3px ${c} !important;`;
    const pngs = [await shot("color: transparent !important; -webkit-text-fill-color: transparent !important;"), await shot(paint("#fff")), await shot(paint("#000"))];
    return page.evaluate(
      async ({ pngs, blocks }) => {
        const read = async (png: string) => {
          const img = new Image();
          img.src = `data:image/png;base64,${png}`;
          await img.decode();
          const c = document.createElement("canvas");
          [c.width, c.height] = [img.width, img.height];
          const ctx = c.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(img, 0, 0);
          return { ctx, s: img.width / innerWidth };
        };
        const [hidden, white, black] = await Promise.all(pngs.map(read));
        const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
        const pixels = ({ ctx, s }: { ctx: CanvasRenderingContext2D; s: number }, [x0, y0, x1, y1]: number[]) =>
          ctx.getImageData(Math.floor(x0 * s), Math.floor(y0 * s), Math.max(1, Math.floor((x1 - x0) * s)), Math.max(1, Math.floor((y1 - y0) * s))).data;
        const SCRIM = 5;
        return blocks.map((b) => {
          const px: [number, number, number, number][] = [];
          let lit = 0;
          for (const rect of b.rects) {
            const d = pixels(hidden, rect);
            for (let i = 0; i < d.length; i += 4) px.push([lum(d[i], d[i + 1], d[i + 2]), d[i], d[i + 1], d[i + 2]]);
            const [w, k] = [pixels(white, rect), pixels(black, rect)];
            for (let i = 0; i < w.length; i += 4) lit = Math.max(lit, (w[i] - k[i] + w[i + 1] - k[i + 1] + w[i + 2] - k[i + 2]) / 3);
          }
          const through = Math.min(1, lit / 255 / b.opacity);
          px.sort((p, q) => p[0] - q[0]);
          const behind = px[Math.min(px.length - 1, Math.floor(px.length * 0.98))].slice(1) as [number, number, number];
          // What lies under the cover, and the text over that, seen back through the cover.
          const under = behind.map((v) => Math.min(255, Math.max(0, (v - (1 - through) * SCRIM) / Math.max(through, 1e-3))));
          const [tr, tg, tb, a] = b.color;
          const seen = [tr, tg, tb].map((t, i) => through * (t * a + under[i] * (1 - a)) + (1 - through) * SCRIM);
          const text = lum(seen[0], seen[1], seen[2]);
          const back = lum(...behind);
          return { ...b, behind, through, ratio: (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05) };
        });
      },
      { pngs, blocks },
    );
  }

  // Every project at both tiers; on the desktop project also a 1024×768 laptop and an iPad held upright
  // (where the map sits beside the text, closest to it). Time held at the start, and at med once more a
  // little later, with the mist, the drizzle, the clouds and the flicker moved on.
  for (const [q, size, time] of [["med"], ["low"], ["med", [1024, 768]], ["med", [820, 1180]], ["med", undefined, 41.3]] as [string, [number, number]?, number?][]) {
    test(`every text block keeps 4.5:1 against the frame behind it (q=${q}${size ? `, ${size.join("×")}` : ""}${time ? `, ${time} s in` : ""})`, async ({ page }, info) => {
      test.skip(!!size && info.project.name !== "desktop", "window sizes are set on the desktop project");
      // Every chapter twice, three software-drawn screenshots each: a minute alone, more beside other tests.
      test.setTimeout(180_000);
      if (size) await page.setViewportSize({ width: size[0], height: size[1] });
      await open(page, `&q=${q}${time ? `&time=${time}` : ""}`);
      if (time) expect(await page.evaluate(() => window.__lap!.time)).toBe(time);
      // Everything that loads after the first frame is in.
      if (q === "med") await expect.poll(async () => (await look(page)).passes, { timeout: 20_000 }).toContain("streaks");
      const keys = await page.evaluate(() => window.__lap!.keys);
      const nearest = (t: number) => keys.reduce((best, v, k) => (Math.abs(v - t) < Math.abs(keys[best] - t) ? k : best), 0);
      const failures: string[] = [];
      for (const [i, stop] of lap.stops.entries()) {
        // (The checker is in a sheet of its own now: axe checks its contrast with the sheet open.)
        const moments: [string, string | number, number?][] = [["start", stop.id], ["middle", nearest(globalT(i, 0.5))]];
        for (const [moment, key, at] of moments) {
          await page.evaluate(
            ([key, at]) => {
              // A jump lands an element at the top of the screen (under the HUD); a scroll margin lands it
              // that far down instead, with the camera already there.
              const el = typeof key === "string" ? document.getElementById(key) : null;
              if (el && at) el.style.scrollMarginTop = `calc(${at * innerHeight}px - var(--hud-h) - 1rem)`;
              window.__lap!.jump(key);
              el?.style.removeProperty("scroll-margin-top");
              window.__lap!.redraw();
            },
            [key, at ?? 0] as const,
          );
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 150)))));
          await revealed(page);
          for (const b of await contrasts(page)) {
            const need = b.large ? 3 : 4.5;
            if (b.ratio < need) failures.push(`${stop.id} ${moment}: "${b.text}" ${b.ratio.toFixed(2)} < ${need} (behind: rgb(${b.behind.join(",")}), through ${b.through.toFixed(2)})`);
          }
        }
      }
      expect(failures, failures.join("\n")).toEqual([]);
    });
  }

  test("the scrim's dark part covers at most 45% of a wide screen", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "a wide screen is the desktop project's");
    await open(page, "&q=low");
    // The dark part: the ::before box, less the fade into the scene past the text's edge.
    const dark = await page.locator(".panel").evaluateAll((els) => {
      const probe = document.createElement("div");
      probe.style.width = "var(--scrim-fade)";
      document.body.append(probe);
      const fade = probe.getBoundingClientRect().width;
      probe.remove();
      return els.map((e) => [e.closest(".stop")!.id, Math.round(parseFloat(getComputedStyle(e, "::before").width) - fade)] as const);
    });
    expect(dark.length).toBeGreaterThanOrEqual(lap.stops.length);
    for (const [id, w] of dark) expect(w, id).toBeLessThanOrEqual(0.45 * 1440);
  });

  test("a new pixel ratio (browser zoom, another screen) redraws at full sharpness", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "the screen's pixel ratio is emulated on the desktop project");
    await open(page, "&q=med");
    const buffer = () => page.evaluate(() => [(document.getElementById("gl") as HTMLCanvasElement).width, innerWidth]);
    expect(await buffer()).toEqual([1440, 1440]);
    // The window moves to a 1.5× screen: the CSS size stays the same, so no resize event fires.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1.5, mobile: false });
    await expect.poll(buffer, { timeout: 5_000 }).toEqual([2160, 1440]);
    // Browser zoom to 200% on that screen: the CSS size halves and the ratio doubles (capped at q=med's 1.5).
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 720, height: 450, deviceScaleFactor: 3, mobile: false });
    await expect.poll(buffer, { timeout: 5_000 }).toEqual([1080, 720]);
    // Back to a 1× screen at full size.
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await expect.poll(buffer, { timeout: 5_000 }).toEqual([1440, 1440]);
  });

  test("resizing frees the old targets", async ({ page }) => {
    test.slow();
    await open(page, "&q=med");
    await expect.poll(async () => (await look(page)).passes, { timeout: 20_000 }).toContain("streaks");
    const textures = () => page.evaluate(() => window.__lap!.info().textures);
    const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100)))));
    await page.setViewportSize({ width: 1440, height: 900 });
    await frames();
    const first = await textures();
    const seen: number[] = [];
    for (const [width, height] of [[800, 600], [1920, 1080], [375, 812], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await frames();
      seen.push(await textures());
    }
    expect(seen.at(-1), JSON.stringify({ first, seen })).toBe(first);
    expect(Math.max(...seen), JSON.stringify({ first, seen })).toBeLessThanOrEqual(first);
  });
});
