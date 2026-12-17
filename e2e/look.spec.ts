import { expect, test, type Page } from "@playwright/test";
import { lap } from "../src/content";
import { canvasStats, running, settled } from "./lap-helpers";

/* The look: the post-processing chain behind the lap (spec 6.4). These run at q=med, where every pass
   is on, unless a test says otherwise. */
const MED = "/?force3d&q=med";
const look = (page: Page) => page.evaluate(() => window.__lap!.look());

/** The signal colour's hue, in degrees: #d4ff3a. */
const SIGNAL_HUE = 73.1;

type FrameRead = { chapter: number; mean: number; hue: number; n: number; brightest: [number, number]; windows: number[] };
/** Jumps the camera to keyframe `k`, redraws, and reads the canvas at full size in the same frame: the
    chapter it's in, its mean brightness (0–1), the median hue of its saturated bright pixels (S > 0.5,
    V > 0.6: the racing line, the start lights) and how many there are, the brightest of those, and the
    mean brightness of each square window asked for ([x, y, radius]). */
const frame = (page: Page, k: number, windows: [number, number, number][] = []) =>
  page.evaluate(
    ([k, windows]) =>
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
          let best = -1;
          let bx = 0;
          let by = 0;
          const hues: number[] = [];
          for (let i = 0, px = 0; i < d.length; i += 4, px++) {
            const r = d[i] / 255;
            const g = d[i + 1] / 255;
            const b = d[i + 2] / 255;
            sum += (r + g + b) / 3;
            const mx = Math.max(r, g, b);
            const mn = Math.min(r, g, b);
            if (mx > 0.6 && (mx - mn) / mx > 0.5) {
              let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
              h *= 60;
              hues.push(h < 0 ? h + 360 : h);
              if (mx > best) [best, bx, by] = [mx, px % W, Math.floor(px / W)];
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
            hue: hues.length ? hues[hues.length >> 1] : NaN,
            n: hues.length,
            brightest: [bx, by],
            windows: windows.map(win),
          });
        });
      }),
    [k, windows] as const,
  );

/** Opens the lap with these passes, everything loaded. */
async function open(page: Page, query: string) {
  await page.goto(`/?force3d${query}`);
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

  test("grain is fine, and still at rest", async ({ page }) => {
    await open(page, "&q=med");
    await frame(page, 1);
    // At rest nothing is drawn, so the grain can't crawl.
    const before = await page.evaluate(() => window.__lap!.frames);
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.__lap!.frames)).toBe(before);
    // Two frames drawn at the same pose: the grain differs, finely (grain, not snow).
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

  test("the vignette darkens the corners", async ({ page }) => {
    test.slow();
    /** The mean brightness (0–1) of the four corner 64×64 patches and of the centre one. */
    const patches = async (k: number) => {
      const W = await page.evaluate(() => (document.getElementById("gl") as HTMLCanvasElement).width);
      const H = await page.evaluate(() => (document.getElementById("gl") as HTMLCanvasElement).height);
      const corners: [number, number, number][] = [[32, 32, 32], [W - 33, 32, 32], [32, H - 33, 32], [W - 33, H - 33, 32]];
      const f = await frame(page, k, [...corners, [W >> 1, H >> 1, 32]]);
      return { corners: f.windows.slice(0, 4).reduce((a, b) => a + b) / 4, centre: f.windows[4] };
    };
    await open(page, "&q=med&fx=tone,bloom");
    const keys = await page.evaluate(() => window.__lap!.keys.length);
    const grid: number[] = [];
    for (let k = 0; k < keys && (await frame(page, k)).chapter === 0; k++) grid.push(k);
    const k = grid[grid.length >> 1]; // the middle of the grid chapter
    const plain = await patches(k);
    await open(page, "&q=med&fx=tone,bloom,vignette");
    const vignetted = await patches(k);
    expect(vignetted.corners).toBeLessThan(plain.corners * 0.9);
    expect(Math.abs(vignetted.centre - plain.centre)).toBeLessThanOrEqual(plain.centre * 0.03);
  });

  test("depth of field arrives after the first frame on med, never on low", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await open(page, "&q=med");
    await expect.poll(async () => (await look(page)).passes, { timeout: 20_000 }).toContain("dof");
    expect((await look(page)).passes).toEqual(["tone", "bloom", "grain", "vignette", "dof", "ca", "warp"]);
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
    test.slow(); // two settles at q=med under the software renderer
    await recordWarp(page);
    await open(page, "&q=med");
    // Near the end of the grid, at rest.
    await page.evaluate(() => {
      const next = document.getElementById("scam-detection")!.getBoundingClientRect().top + scrollY;
      scrollTo({ top: next - innerHeight * 0.3, behavior: "instant" });
    });
    await expect.poll(() => page.evaluate(() => window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0), { timeout: 30_000 }).toBe(true);
    expect(await maxWarp(page)).toBe(0);
    // Then a quick flick over the line.
    await page.evaluate(() => {
      const next = document.getElementById("scam-detection")!.getBoundingClientRect().top + scrollY;
      scrollTo({ top: next + innerHeight * 0.6, behavior: "instant" });
    });
    await expect.poll(() => maxWarp(page), { timeout: 10_000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await look(page)).warp, { timeout: 5_000 }).toBe(0);
    await expect.poll(() => page.evaluate(() => window.__lap!.t === window.__lap!.target && window.__lap!.velocity === 0), { timeout: 30_000 }).toBe(true);
    // At rest, with the warp gone, nothing is drawn.
    const frames = await page.evaluate(() => window.__lap!.frames);
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => window.__lap!.frames)).toBe(frames);
  });

  test("a deep link never warps", async ({ page }) => {
    await recordWarp(page);
    await page.goto("/?force3d&q=med#vehicle-counter");
    await running(page);
    await settled(page);
    await page.waitForTimeout(1000);
    expect(await maxWarp(page)).toBe(0);
    expect(await page.evaluate(() => window.__lap!.chapter)).toBe(lap.stops.findIndex((s) => s.id === "vehicle-counter"));
  });
});
