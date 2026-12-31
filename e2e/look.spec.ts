import { expect, test, type Page } from "@playwright/test";
import { lap } from "../src/content";
import { chapterStart, globalT, type StopId } from "../src/lap/chapters";
import { atRest, canvasStats, goTo, PANELS, revealed, running, settled, SMALL, STUDIOS } from "./lap-helpers";

/* The look: the post-processing chain behind the lap (spec 6.4). These run at q=med, where every pass
   is on, unless a test says otherwise. */
/** At q=med, with time held still (?still) so frames compare exactly; the tests of life at rest open live. */
const MED = "/?force3d&q=med&still";
const look = (page: Page) => page.evaluate(() => window.__lap!.look());

/** Each chapter's hue, in degrees, as src/lap/set/sets.ts lights it. The paddock is white, with the grid's red line on
    the car. */
const HUES: Partial<Record<StopId, [from: number, to: number]>> = {
  grid: [345, 25],
  "f1-simulator": [35, 65],
  "lap-delta": [205, 245],
  "vehicle-counter": [120, 170],
  "pit-lane": [320, 355],
  contact: [5, 45],
};

type FrameRead = { chapter: number; mean: number; rgb: [number, number, number]; hue: number; n: number; black: number; windows: number[] };
/** Jumps the camera to keyframe `k`, redraws, and reads the canvas at full size in the same frame: the
    chapter it's in, its mean brightness (0–1) and mean colour, how much of it is black (0–1), the median hue of its saturated bright pixels (S > 0.5,
    V > 0.6: the lamps, the lines, the trails) and how many there are, and the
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
          let black = 0;
          const rgb: [number, number, number] = [0, 0, 0];
          const hues: number[] = [];
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i] / 255;
            const g = d[i + 1] / 255;
            const b = d[i + 2] / 255;
            sum += (r + g + b) / 3;
            if (Math.max(r, g, b) < 0.06) black++;
            rgb[0] += r;
            rgb[1] += g;
            rgb[2] += b;
            const mx = Math.max(r, g, b);
            const mn = Math.min(r, g, b);
            if (mx > 0.6 && (mx - mn) / mx > 0.5) {
              let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
              h *= 60;
              hues.push(h < 0 ? h + 360 : h);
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
            black: black / (W * H),
            windows: windows.map(win),
          });
        });
      }),
    [k, windows] as const,
  );

/** Opens the lap with these passes, everything loaded. */
async function open(page: Page, query: string, { live = false } = {}) {
  await page.goto(`/?force3d${live ? "" : "&still"}${query}`);
  await running(page);
  await settled(page);
}

test.describe("the look", () => {
  for (const q of ["low", "high"])
    test(`every shader compiles (q=${q})`, async ({ page }) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      await page.goto(`/?force3d&q=${q}`);
      await running(page);
      await expect.poll(() => page.evaluate(() => Object.values(window.__lap!.parts()).every((s) => s === "loaded")), { timeout: 90_000 }).toBe(true);
      expect(errors).toEqual([]);
    });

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

  test("lamps glow: bloom spreads their light", async ({ page }) => {
    test.slow();
    await open(page, "&q=med&fx=tone");
    const plain = await frame(page, 0);
    await open(page, "&q=med&fx=tone,bloom");
    expect((await frame(page, 0)).mean).toBeGreaterThan(plain.mean * 1.02);
  });

  test("every chapter stands on black, lit in its own colour, but for the paddock's white", async ({ page }) => {
    test.slow();
    await open(page, "&q=med");
    const keys = await page.evaluate(() => window.__lap!.keys);
    const seen: Record<string, { hue: number; mean: number; black: number }> = {};
    for (const [i, { id }] of lap.stops.entries()) {
      const at = globalT(i, 0.25);
      const k = keys.reduce((best, v, j) => (Math.abs(v - at) < Math.abs(keys[best] - at) ? j : best), 0);
      await frame(page, k);
      // The whole picture: the smoke, and a project's far lights, come after the rest.
      await expect
        .poll(() => page.evaluate((far) => window.__lap!.look().passes.includes("smoke") && (!far || !!window.__lap!.set().place), !["grid", "paddock", "contact"].includes(id)), { timeout: 90_000 })
        .toBe(true);
      const f = await frame(page, k);
      seen[id] = { hue: Math.round(f.hue), mean: Math.round(f.mean * 1000) / 1000, black: Math.round(f.black * 100) / 100 };
      const want = HUES[id];
      if (want) {
        const inside = want[0] < want[1] ? f.hue >= want[0] && f.hue <= want[1] : f.hue >= want[0] || f.hue <= want[1];
        expect(inside, `${id}: ${JSON.stringify(seen)}`).toBe(true);
      }
      // The colour is in the lights and the smoke they fall through: between them the picture is black, a fifth of it at
      // the least (Luvneet's choice, with the smoke in). The paddock is white.
      if (id === "paddock") expect(f.mean, JSON.stringify(seen)).toBeGreaterThan(0.6);
      else expect(f.black, `${id}: ${JSON.stringify(seen)}`).toBeGreaterThan(0.2);
      // But never empty.
      expect(f.mean, `${id}: ${JSON.stringify(seen)}`).toBeGreaterThan(0.015);
    }
  });

  test("the car drives from each chapter to the next: flat out on every line it moves over, still for every panel", async ({ page }) => {
    test.slow();
    await open(page, "&q=low");
    for (let i = 1; i < lap.stops.length; i++) {
      await goTo(page, chapterStart(i));
      const l = await look(page);
      expect(l, lap.stops[i].id).toMatchObject({ from: lap.stops[i - 1].id, to: lap.stops[i].id });
      // Between two sectors the car stays, and the camera goes through it, in the dark.
      if (["lap-delta", "vehicle-counter"].includes(lap.stops[i].id)) {
        expect(l.flood, lap.stops[i].id).toBe(0);
        continue;
      }
      expect(l.flood, lap.stops[i].id).toBeGreaterThan(0.99);
      // Something to see on the way: the gantry and the lights going by, never a black gap.
      expect((await canvasStats(page)).mean / 765, lap.stops[i].id).toBeGreaterThan(0.012);
    }
    for (const p of PANELS) {
      await goTo(page, p.t);
      expect((await look(page)).flood, `${p.stop} ${p.beat + 1}`).toBe(0);
    }
  });

  test("grain is fine, and alive at rest", async ({ page }) => {
    // It loads the lap at med twice, each time until its loading settles: under the software renderer that
    // is most of 30 s.
    test.slow();
    await open(page, "&q=med", { live: true });
    await frame(page, 1);
    // At rest the lap still draws, so the grain lives: once its loading has settled.
    await settled(page);
    const before = await page.evaluate(() => window.__lap!.frames);
    await expect.poll(() => page.evaluate(() => window.__lap!.frames), { timeout: 15_000 }).toBeGreaterThan(before);
    // Two frames drawn at the same pose, with time held still so only the grain can differ: it differs,
    // finely (grain, not snow).
    await open(page, "&q=med");
    await frame(page, 1);
    // Nor may a pass or a surface come in between the two.
    await settled(page);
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
    // No passes: no grain or dither, so only the world (dust, lamps, breathing) can differ.
    await open(page, "&q=low&fx=none", { live: true });
    expect(await restingChange(page, 500)).toBeGreaterThan(0.001);
    await open(page, "&q=low&fx=none");
    expect(await restingChange(page, 500)).toBe(0);
  });

  test("the smoke and the lights round the car move while nobody scrolls", async ({ page }) => {
    test.slow();
    /** The picture's brightness at each project's name, by the lap's clock. The camera holds still: only what runs by
        that clock can differ. No passes, so no grain. */
    const at = async (time: number) => {
      await open(page, `&q=low&fx=none&time=${time}`);
      const seen: Record<string, number[]> = {};
      for (const stop of ["f1-simulator", "lap-delta", "pit-lane"]) {
        await goTo(page, PANELS.find((p) => p.stop === stop)!.t);
        seen[stop] = await page.evaluate(
          () =>
            new Promise<number[]>((resolve) => {
              window.__lap!.redraw();
              requestAnimationFrame(() => {
                const gl = document.getElementById("gl") as HTMLCanvasElement;
                const c = document.createElement("canvas");
                [c.width, c.height] = [480, Math.round((480 * gl.height) / gl.width)];
                const ctx = c.getContext("2d", { willReadFrequently: true })!;
                ctx.drawImage(gl, 0, 0, c.width, c.height);
                const d = ctx.getImageData(0, 0, c.width, c.height).data;
                resolve(Array.from({ length: d.length / 4 }, (_, i) => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])));
              });
            }),
        );
      }
      return seen;
    };
    const [a, b] = [await at(10), await at(11)];
    for (const stop of Object.keys(a)) {
      // By more than a tenth of the scale, where it can't be missed.
      const share = a[stop].filter((v, i) => Math.abs(v - b[stop][i]) > 25).length / a[stop].length;
      expect.soft(share, stop).toBeGreaterThan(0.004);
    }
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
    /** The middle one of a chapter's keys, looked for from `from`, `step` at a time. */
    const middle = async (chapter: number, from: number, step: 1 | -1) => {
      const own: number[] = [];
      for (let k = from; k >= 0 && k < keys; k += step) {
        if ((await frame(page, k)).chapter === chapter) own.push(k);
        else if (own.length) break;
      }
      return own[own.length >> 1];
    };
    const [grid, paddock] = [await middle(0, 0, 1), await middle(5, keys - 1, -1)];
    const plain = [await patches(grid), await patches(paddock)];
    await open(page, "&q=med&fx=tone,bloom,vignette");
    const vignetted = [await patches(grid), await patches(paddock)];
    const seen = JSON.stringify({ plain, vignetted });
    // The vignette is a lens's falloff, in light before tone mapping. A dark set has little in its corners to darken
    // (on a phone's screen, next to nothing), but the brightest of them loses at least a tenth.
    const brightest = plain[0].corners.indexOf(Math.max(...plain[0].corners));
    expect(plain[0].corners[brightest], seen).toBeGreaterThan(0);
    expect(vignetted[0].corners[brightest], seen).toBeLessThan(plain[0].corners[brightest] * 0.9);
    // The paddock's white reaches every corner. It is near the top of the tone curve, and dims less, as on film.
    plain[1].corners.forEach((before, i) => {
      expect(before, seen).toBeGreaterThan(0.6);
      expect(vignetted[1].corners[i], seen).toBeLessThan(before * 0.97);
    });
    // And the middle is left alone.
    for (const i of [0, 1]) expect(Math.abs(vignetted[i].centre - plain[i].centre), seen).toBeLessThanOrEqual(plain[i].centre * 0.03);
  });

  test("depth of field arrives after the first frame on med, never on low", async ({ page }) => {
    // The whole lap loads twice, in software.
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await open(page, "&q=med");
    await expect.poll(async () => (await look(page)).passes, { timeout: 90_000 }).toContain("dof");
    // (The streaks, the dirt and the occlusion may have arrived after it, too.)
    expect((await look(page)).passes.filter((n) => !["streaks", "dirt", "ao", "smoke"].includes(n))).toEqual(["tone", "bloom", "grain", "vignette", "dof", "ca", "warp", "liquid", "haze"]);
    expect((await canvasStats(page)).spread).toBeGreaterThan(20);
    await open(page, "&q=low");
    await page.waitForTimeout(1000);
    expect((await look(page)).passes).not.toContain("dof");
    expect(errors).toEqual([]);
  });

  test("depth of field softens what stands behind the car in the opening shot", async ({ page }) => {
    test.slow();
    /** Detail in the upper third, where the lamps and their gantry stand (the car, below, is in focus): the mean
        square of the step between neighbouring pixels. A blur always lowers it: a hard edge's one great step
        becomes many small ones. */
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
              const { data: d, width: W, height: H } = ctx.getImageData(0, 0, c.width, Math.floor(c.height / 3));
              const lum = (x: number, y: number) => {
                const i = (y * W + x) * 4;
                return d[i] + d[i + 1] + d[i + 2];
              };
              let n = 0;
              let all = 0;
              for (let y = 0; y < H - 1; y++)
                for (let x = 0; x < W - 1; x++) {
                  const v = lum(x, y);
                  n += (v - lum(x + 1, y)) ** 2 + (v - lum(x, y + 1)) ** 2;
                  all += 2;
                }
              resolve(n / all);
            });
          }),
      );
    await open(page, "&q=med&fx=tone,bloom");
    const sharp = await detail();
    await open(page, "&q=med&fx=tone,bloom,dof");
    await expect.poll(async () => (await look(page)).passes, { timeout: 90_000 }).toContain("dof");
    const soft = await detail();
    expect(soft, JSON.stringify({ sharp, soft })).toBeLessThan(sharp * 0.8);
  });

  /** What `fx` changes at `t`, against the same frame without it: how much light it takes and gives, over the picture
      (0–1), and how much of the picture it changes at all; and by how much it changes a part of it (`part`: left, top,
      right and bottom, as shares). `screen`: whose recording is in sight, which must have come both times. */
  const changes = async (page: Page, t: number, fx: string, part: [number, number, number, number] = [0, 0, 1, 1], screen?: "f1-simulator" | "pit-lane") => {
    const W = 480;
    const shows = async () => {
      // The projects' far lights come a moment after the rest, all at once: in for one picture and not for the other,
      // they would be all the difference there is.
      const placed = () => page.evaluate((t) => (window.__lap!.to(t), window.__lap!.redraw(), window.__lap!.set().place), NAMED);
      await expect.poll(placed, { timeout: 90_000 }).toBe("lap-delta");
      if (!screen) return;
      await page.evaluate((t) => window.__lap!.to(t), t);
      const held = () => page.evaluate((s) => (window.__lap!.redraw(), window.__lap!.screens()?.[s]), screen);
      await expect.poll(async () => { const s = await held(); return !!s && s.frames > 0 && s.loaded === s.frames && s.drawn > 0; }, { timeout: 90_000 }).toBe(true);
      await page.waitForTimeout(400);
    };
    const read = () =>
      page.evaluate(
        (t) =>
          new Promise<number[]>((resolve) => {
            window.__lap!.to(t);
            window.__lap!.redraw();
            requestAnimationFrame(() => {
              const gl = document.getElementById("gl") as HTMLCanvasElement;
              const c = document.createElement("canvas");
              c.width = 480;
              c.height = Math.round((480 * gl.height) / gl.width);
              const ctx = c.getContext("2d", { willReadFrequently: true })!;
              ctx.drawImage(gl, 0, 0, c.width, c.height);
              const d = ctx.getImageData(0, 0, c.width, c.height).data;
              resolve(Array.from({ length: d.length / 4 }, (_, i) => (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765));
            });
          }),
        t,
      );
    await open(page, "&q=med&time=2&fx=tone");
    await shows();
    const plain = await read();
    await open(page, `&q=med&time=2&fx=tone,${fx}`);
    await expect.poll(async () => (await look(page)).passes, { timeout: 90_000 }).toEqual(["tone", fx]);
    await shows();
    const with_ = await read();
    // (A pass more rounds its colours once more: a step or two of 255 is no change.)
    const by = with_.map((v, i) => (Math.abs(v - plain[i]) > 0.01 ? v - plain[i] : 0));
    const mean = (of: (v: number) => number) => by.reduce((s, v) => s + of(v), 0) / by.length;
    const H = by.length / W;
    const inside = by.filter((_, i) => { const [x, y] = [(i % W) / W, Math.floor(i / W) / H]; return x >= part[0] && y >= part[1] && x < part[2] && y < part[3]; });
    return { within: inside.reduce((s, v) => s + Math.abs(v), 0) / inside.length, takes: mean((v) => Math.max(0, -v)), gives: mean((v) => Math.max(0, v)), over: mean((v) => Number(Math.abs(v) > 0.02)) };
  };

  /** Lap Delta's name, over the whole car: no screen is in sight, whose recording may be in for one frame and not for
      the other. */
  const NAMED = 0.2432;
  /** StockPredict's second panel: its recording hangs behind the exhausts. */
  const READ = PANELS.find((p) => p.stop === "pit-lane" && p.beat === 5)!.t;

  test("ambient occlusion takes light from the car's corners, and gives none", async ({ page }) => {
    test.slow();
    const by = await changes(page, NAMED, "ao");
    const seen = JSON.stringify(by);
    expect(by.takes, seen).toBeGreaterThan(0.0005);
    expect(by.gives, seen).toBeLessThan(by.takes * 0.1);
    // Its corners, not the whole picture.
    expect(by.over, seen).toBeLessThan(0.35);
  });

  test("ambient occlusion never comes on the low tier, where the haze still does", async ({ page }) => {
    await open(page, "&q=low");
    await page.waitForTimeout(1000);
    const { passes } = await look(page);
    expect(passes).not.toContain("ao");
    expect(passes).toContain("haze");
  });

  test("the heat behind the car moves only what is seen through it", async ({ page }) => {
    test.slow();
    const by = await changes(page, NAMED, "haze");
    const seen = JSON.stringify(by);
    expect(by.over, seen).toBeGreaterThan(0.0005);
    expect(by.over, seen).toBeLessThan(0.15);
  });

  test("the smoke gives the dark light behind the car, takes none, and leaves the picture's foot black", async ({ page }) => {
    test.slow();
    // On the opening shot, which has the most of it.
    const by = await changes(page, 0, "smoke", [0, 0.9, 1, 1]);
    const seen = JSON.stringify(by);
    expect(by.gives, seen).toBeGreaterThan(0.01);
    expect(by.takes, seen).toBeLessThan(0.001);
    // It is seen where the lamps fall, not everywhere.
    expect(by.over, seen).toBeGreaterThan(0.1);
    expect(by.over, seen).toBeLessThan(0.75);
    expect(by.within, seen).toBeLessThan(0.03);
  });

  test("no smoke lies over a recording that is read", async ({ page, isMobile }) => {
    test.slow();
    // Well inside the screen, with nothing before it.
    const by = await changes(page, 0.148, "smoke", isMobile ? [0.2, 0.2, 0.8, 0.36] : [0.48, 0.18, 0.86, 0.5], "f1-simulator");
    const seen = JSON.stringify(by);
    // Beside it there is a trace, where it leaves any room (on a phone it doesn't), and no floor to mirror it; over it none at all.
    if (!isMobile) expect(by.gives, seen).toBeGreaterThan(0.00003);
    expect(by.within, seen).toBeLessThan(0.0001);
  });

  test("the hot air bends nothing of a recording that is read, though it does what is beside it", async ({ page, isMobile }) => {
    test.slow();
    const by = await changes(page, READ, "haze", isMobile ? [0.2, 0.2, 0.8, 0.33] : [0.42, 0.14, 0.9, 0.5], "pit-lane");
    expect(by.within, JSON.stringify(by)).toBeLessThan(0.0001);
    expect(by.over, JSON.stringify(by)).toBeGreaterThan(0);
  });

  test("the paddock has no smoke, and phones have it elsewhere", async ({ page }) => {
    test.slow();
    const by = await changes(page, 0.7552, "smoke");
    expect(by.over, JSON.stringify(by)).toBeLessThan(0.002);
    await open(page, "&q=low");
    await expect.poll(async () => (await look(page)).passes, { timeout: 90_000 }).toContain("smoke");
  });

  test("the pointer, or a finger, scatters the particles, which settle again; held still, nothing does", async ({ page, isMobile }) => {
    test.slow();
    const sweep = async () => {
      if (isMobile) {
        const touch = await page.context().newCDPSession(page);
        const at = (type: "touchStart" | "touchMove" | "touchEnd", i: number) =>
          touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 60 + 14 * i, y: 200 + 3 * i }] });
        await at("touchStart", 0);
        for (let i = 1; i <= 12; i++) await at("touchMove", i);
        return at("touchEnd", 12);
      }
      await page.mouse.move(200, 200);
      for (let i = 1; i <= 12; i++) await page.mouse.move(200 + 12 * i, 200 + 6 * i);
    };
    const scattered = async () => (await look(page)).scattered;
    await open(page, "&q=low&fx=none", { live: true });
    expect(await scattered()).toBe(false);
    await sweep();
    await expect.poll(scattered).toBe(true);
    await expect.poll(scattered, { timeout: 30_000 }).toBe(false);
    await open(page, "&q=low&fx=none");
    await sweep();
    await page.waitForTimeout(500);
    expect(await scattered()).toBe(false);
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
    // Two settles at q=med under the software renderer, some 35 frames each.
    test.setTimeout(360_000);
    await page.setViewportSize(SMALL);
    await recordWarp(page);
    await open(page, "&q=med");
    // Near the end of the grid, at rest.
    await page.evaluate(() => {
      const next = document.getElementById("f1-simulator")!.getBoundingClientRect().top + scrollY;
      scrollTo({ top: next - innerHeight * 0.3, behavior: "instant" });
    });
    await expect.poll(() => page.evaluate(() => window.__lap!.target)).toBeGreaterThan(0);
    await atRest(page);
    expect(await maxWarp(page)).toBe(0);
    // Then a quick flick over the line.
    await page.evaluate(() => {
      const next = document.getElementById("f1-simulator")!.getBoundingClientRect().top + scrollY;
      scrollTo({ top: next + innerHeight * 0.6, behavior: "instant" });
    });
    await expect.poll(() => maxWarp(page), { timeout: 60_000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await look(page)).warp, { timeout: 60_000 }).toBe(0);
    await atRest(page);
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
    await expect.poll(async () => (await look(page)).passes, { timeout: 90_000 }).toEqual(["tone", "bloom", "grain", "vignette", "ao", "dof", "ca", "warp", "liquid", "haze", "smoke", "streaks", "dirt"]);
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
    /** The opening shot's brightness (0–1), pixel by pixel, over the top half of the frame: the lamps' half. */
    const opening = () =>
      page.evaluate(
        () =>
          new Promise<{ W: number; lum: number[] }>((resolve) => {
            window.__lap!.jump(0);
            window.__lap!.redraw();
            requestAnimationFrame(() => {
              const gl = document.getElementById("gl") as HTMLCanvasElement;
              const c = document.createElement("canvas");
              // Drawn smaller: what is measured is a third of the screen long.
              c.width = 360;
              c.height = Math.round((360 * gl.height) / gl.width);
              const ctx = c.getContext("2d", { willReadFrequently: true })!;
              ctx.drawImage(gl, 0, 0, c.width, c.height);
              const d = ctx.getImageData(0, 0, c.width, c.height >> 1).data;
              resolve({ W: c.width, lum: Array.from({ length: d.length / 4 }, (_, i) => (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765) });
            });
          }),
      );
    // The depth of field is on, as a visitor sees it: it softens the lamps, and the streaks must still
    // come from them.
    await open(page, "&q=med&fx=tone,bloom,dof");
    await expect.poll(async () => (await look(page)).passes, { timeout: 90_000 }).toContain("dof");
    const before = await opening();
    await open(page, "&q=med&fx=tone,bloom,dof,streaks");
    await expect.poll(async () => (await look(page)).passes, { timeout: 90_000 }).toEqual(["tone", "bloom", "dof", "streaks"]);
    const after = await opening();
    // Where the streaks add light: the longest run across, against the longest down. One pixel can lie right at the limit
    // and fall either side of it from one drawing to the next, so a gap of one doesn't end a run.
    const { W, lum } = after;
    const H = lum.length / W;
    const lit = (x: number, y: number) => lum[y * W + x] - before.lum[y * W + x] > 0.01;
    const longest = (lines: number, length: number, at: (line: number, i: number) => boolean) => {
      let best = 0;
      for (let line = 0; line < lines; line++)
        for (let i = 0, from = -1, last = -9; i < length; i++) {
          if (!at(line, i)) continue;
          if (i - last > 2) from = i;
          last = i;
          best = Math.max(best, i - from + 1);
        }
      return best;
    };
    const across = longest(H, W, (y, x) => lit(x, y));
    const down = longest(W, H, (x, y) => lit(x, y));
    expect(across, JSON.stringify({ across, down })).toBeGreaterThan(15);
    expect(across, JSON.stringify({ across, down })).toBeGreaterThan(down * 2);
  });

  /* WCAG 2.1 AA over a moving scene: each run of text against the brightest and the darkest of what's
     behind it. */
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
          // A panel whose shot isn't on: nobody sees it.
          if (opacity < 0.05) continue;
          // A mixed colour is given as shares of one: color(srgb 0.9 0.6 0.5).
          const m = cs.color.match(/[\d.]+/g)!.map(Number).map((v, i) => (cs.color.startsWith("color(") && i < 3 ? v * 255 : v));
          const px = parseFloat(cs.fontSize);
          out.push({ text: text.slice(0, 40), rects, color: [m[0], m[1], m[2], (m[3] ?? 1) * opacity], opacity, large: px >= 24 || (Number(cs.fontWeight) >= 700 && px >= 18.66) });
        }
      }
      return out;
    });

  /** Measures each run's contrast against the 2nd- and 98th-percentile brightest pixels behind it, from a shot with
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
          // The worst of the two ends: light words over a light, dark ones over a dark.
          const at = (share: number) => {
            const behind = px[Math.min(px.length - 1, Math.floor(px.length * share))].slice(1) as [number, number, number];
          // What lies under the cover, and the text over that, seen back through the cover.
          const under = behind.map((v) => Math.min(255, Math.max(0, (v - (1 - through) * SCRIM) / Math.max(through, 1e-3))));
          const [tr, tg, tb, a] = b.color;
          const seen = [tr, tg, tb].map((t, i) => through * (t * a + under[i] * (1 - a)) + (1 - through) * SCRIM);
          const text = lum(seen[0], seen[1], seen[2]);
          const back = lum(...behind);
            return { ...b, behind, through, ratio: (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05) };
          };
          const [lo, hi] = [at(0.02), at(0.98)];
          return lo.ratio < hi.ratio ? lo : hi;
        });
      },
      { pngs, blocks },
    );
  }

  // Every project at both tiers; on the desktop project also a 1024×768 laptop and an iPad held upright
  // (where the map sits beside the text, closest to it). Time held at the start, and at med once more a
  // little later, with the dust and the lamps moved on.
  for (const [q, size, time] of [["med"], ["low"], ["med", [1024, 768]], ["med", [820, 1180]], ["med", undefined, 41.3]] as [string, [number, number]?, number?][]) {
    test(`every text block keeps 4.5:1 against the frame behind it (q=${q}${size ? `, ${size.join("×")}` : ""}${time ? `, ${time} s in` : ""})`, async ({ page }, info) => {
      test.skip(!!size && info.project.name !== "desktop", "window sizes are set on the desktop project");
      // Every panel, three software-drawn screenshots each: minutes, more beside other tests.
      test.setTimeout(420_000);
      if (size) await page.setViewportSize({ width: size[0], height: size[1] });
      await open(page, `&q=${q}${time ? `&time=${time}` : ""}`);
      if (time) expect(await page.evaluate(() => window.__lap!.time)).toBe(time);
      // Everything that loads after the first frame is in.
      if (q === "med") await expect.poll(async () => (await look(page)).passes, { timeout: 90_000 }).toContain("streaks");
      const failures: string[] = [];
      for (const { stop, beat, t } of PANELS) {
        await goTo(page, t);
        await revealed(page);
        const read = await contrasts(page);
        // The panel's own words are among them.
        expect(read.length, `${stop} ${beat + 1}`).toBeGreaterThan(5);
        for (const b of read) {
          const need = b.large ? 3 : 4.5;
          if (b.ratio < need) failures.push(`${stop} ${beat + 1}: "${b.text}" ${b.ratio.toFixed(2)} < ${need} (behind: rgb(${b.behind.join(",")}), through ${b.through.toFixed(2)})`);
        }
      }
      expect(failures, failures.join("\n")).toEqual([]);
    });
  }

  test("a new pixel ratio (browser zoom, another screen) redraws as sharp as the tier draws", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop", "the screen's pixel ratio is emulated on the desktop project");
    await open(page, "&q=med");
    const buffer = () => page.evaluate(() => [(document.getElementById("gl") as HTMLCanvasElement).width, innerWidth]);
    expect(await buffer()).toEqual([1440, 1440]);
    // The window moves to a 1.5× screen: the CSS size stays the same, so no resize event fires.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1.5, mobile: false });
    // Not at all of its 2160: no more pixels than 1920×1200, at q=med.
    await expect.poll(buffer, { timeout: 15_000 }).toEqual([1920, 1440]);
    // Browser zoom to 200% on that screen: the CSS size halves and the ratio doubles (capped at q=med's 1.5).
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 720, height: 450, deviceScaleFactor: 3, mobile: false });
    await expect.poll(buffer, { timeout: 15_000 }).toEqual([1080, 720]);
    // Back to a 1× screen at full size.
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await expect.poll(buffer, { timeout: 15_000 }).toEqual([1440, 1440]);
  });

  test("resizing frees the old targets", async ({ page }) => {
    test.slow();
    await open(page, "&q=med");
    await expect.poll(async () => (await look(page)).passes, { timeout: 90_000 }).toContain("streaks");
    // Every set's reflections are in, so no texture is still to come.
    await expect.poll(() => page.evaluate(() => window.__lap!.set().studios), { timeout: 90_000 }).toBe(STUDIOS);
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
