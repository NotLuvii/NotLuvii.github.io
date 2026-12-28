import { expect, test, type Page } from "@playwright/test";
import { axe } from "./helpers";
import { atRest, goTo, PANELS, revealed, running, settled, SMALL, STUDIOS } from "./lap-helpers";

/* How the lap loads after its first frame: its models and surfaces, in parts, the visitor's chapter
   first and then ahead in lap order. force3d: the test browsers draw WebGL in software. */
const LAP = "/?force3d&q=min&still";

const file = (url: string) => url.split("?")[0].split("/").pop() as string;

test.describe("loading by chapter", () => {
  test("the car comes first, and a chapter's own prop before the others' where a link lands on it", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => asked.push(file(r.url())));
    const at = (name: string) => {
      const i = asked.indexOf(name);
      expect(i, `${name} was asked for`).toBeGreaterThanOrEqual(0);
      return i;
    };
    await page.goto(LAP);
    await running(page);
    await settled(page);
    expect(at("car-light.glb")).toBeLessThan(at("camera.glb"));
    expect(asked, "one car, the light one, at the low tier").not.toContain("car.glb");
  });

  test("the whole lap still arrives", async ({ page }) => {
    test.slow();
    let decoders = 0;
    page.on("worker", (w) => (decoders += Number(!w.url().includes("/unpack.worker"))));
    await page.goto(LAP);
    await running(page);
    await expect
      .poll(() => page.evaluate(() => ({ props: window.__lap!.props, surfaces: window.__lap!.surfaces })), { timeout: 60_000 })
      .toEqual({ props: "loaded", surfaces: "loaded" });
    const parts = await page.evaluate(() => window.__lap!.parts());
    expect(Object.keys(parts).length).toBeGreaterThan(0);
    expect(Object.entries(parts).filter(([, s]) => s !== "loaded")).toEqual([]);
    // With everything in, the texture decoder and its worker are let go. The recordings' own stays, for the whole lap.
    expect(decoders).toBeGreaterThan(0);
    await expect.poll(() => page.workers().filter((w) => !w.url().includes("/unpack.worker")).length).toBe(0);
  });
});

/** Holds every request for a file until the test lets it go. */
const hold = async (page: Page, pattern: string) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(pattern, async (r) => {
    await gate;
    await r.continue();
  });
  return release;
};
const scene = (page: Page) => page.evaluate(() => document.documentElement.dataset.scene);
const value = async (page: Page) => Number(await page.locator("[data-loader]").getAttribute("aria-valuenow"));
const veil = (page: Page) => page.locator("[data-veil]").evaluate((el) => Number(getComputedStyle(el).opacity));
const TRACK = "**/asphalt_track-rough.ktx2";

test.describe("the loader and the veil", () => {
  test("the loader counts what arrives", async ({ page }) => {
    const release = await hold(page, TRACK);
    await page.goto(LAP);
    await running(page);
    // One reading of all three: some of the first chapter is in, not all, and the scene is still covered.
    await page.waitForFunction(
      () => {
        const now = Number(document.querySelector("[data-loader]")?.getAttribute("aria-valuenow"));
        const veil = document.querySelector("[data-veil]");
        return now >= 1 && now <= 99 && document.documentElement.dataset.scene === "loading" && !!veil && getComputedStyle(veil).opacity === "1";
      },
      null,
      { timeout: 10_000 },
    );
    release();
    await expect.poll(() => scene(page), { timeout: 90_000 }).toBe("ready");
    // All of it, unless a busy machine took so long that the 3 s limit lifted the veil first.
    const waited = await page.evaluate(() => performance.getEntriesByName("lap:scene-ready")[0].startTime - performance.getEntriesByName("lap:first-frame")[0].startTime);
    if (waited < 2900) expect(await value(page)).toBe(100);
    await expect.poll(() => veil(page)).toBe(0);
    await expect(page.locator("[data-loader]")).toBeHidden();
    expect(await page.evaluate(() => performance.getEntriesByName("lap:scene-ready").length)).toBe(1);
  });

  test("the header reads over the veil on a link into the white chapter", async ({ page }) => {
    await hold(page, TRACK);
    await page.goto(`${LAP}#paddock`);
    await running(page);
    const lum = await page.evaluate(() => {
      const of = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).reduce((s, v) => s + Number(v), 0) / 765;
      return { veil: of(getComputedStyle(document.querySelector("[data-veil]")!).backgroundColor), text: of(getComputedStyle(document.querySelector(".loader-value")!).color), scene: document.documentElement.dataset.scene };
    });
    expect(lum.scene).toBe("loading");
    expect(Math.abs(lum.veil - lum.text)).toBeGreaterThan(0.6);
  });

  test("the strip's bars are there before the lap draws", async ({ page }) => {
    await page.route("**/assets/*.js", () => undefined);
    await page.goto(LAP, { waitUntil: "commit" });
    await page.locator(".map a").first().waitFor();
    await expect.poll(() => page.locator(".map a").first().evaluate((a) => getComputedStyle(a, "::after").backgroundImage)).toContain("gradient");
  });

  test("a file that fails still lets the scene in", async ({ page }) => {
    await page.route("**/car-light.glb", (r) => r.abort());
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => scene(page), { timeout: 90_000 }).toBe("ready");
    await expect.poll(() => page.evaluate(() => window.__lap!.parts().car), { timeout: 90_000 }).toBe("failed");
    expect(await page.evaluate(() => window.__lap!.set())).toMatchObject({ stop: "grid", car: false });
  });

  test("the veil lifts 3 s after the first frame whatever is missing", async ({ page }) => {
    await page.route(TRACK, () => undefined);
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => scene(page), { timeout: 20_000 }).toBe("ready");
    // Timed in the page by its own marks: how busy the machine is can delay the lift, never hasten it.
    const waited = await page.evaluate(() => performance.getEntriesByName("lap:scene-ready")[0].startTime - performance.getEntriesByName("lap:first-frame")[0].startTime);
    expect(waited).toBeGreaterThanOrEqual(2900);
    expect(waited).toBeLessThan(5000);
    expect(await value(page)).toBeLessThan(100);
    await expect.poll(() => veil(page)).toBe(0);
    await expect(page.locator("[data-loader]")).toBeHidden();
  });

  test("a lap that never draws lets the loader go", async ({ page }) => {
    // The GPU context goes before the lap's first frame, and never comes back. A busy browser says so
    // (webglcontextlost) only a while later: no frame until then may count as drawn.
    await page.addInitScript(() => {
      let gl: WebGL2RenderingContext | null = null;
      const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, type: string, ...rest: unknown[]) => unknown;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        const made = real.call(this, type, ...rest);
        if (type === "webgl2" && this.id === "gl") gl = made as WebGL2RenderingContext | null;
        return made;
      } as typeof HTMLCanvasElement.prototype.getContext;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (f) =>
        raf((now) => {
          gl?.getExtension("WEBGL_lose_context")?.loseContext();
          gl = null;
          f(now);
        });
      let told = false;
      addEventListener(
        "webglcontextlost",
        (e) => {
          if (told || (e.target as Element).id !== "gl") return;
          told = true;
          e.stopImmediatePropagation();
          e.preventDefault();
          setTimeout(() => e.target!.dispatchEvent(new Event("webglcontextlost", { cancelable: true })), 1000);
        },
        true,
      );
    });
    await page.goto(LAP);
    await expect(page.locator("[data-loader]")).toBeVisible();
    await expect(page.locator("[data-loader]")).toBeHidden({ timeout: 15_000 });
    expect(await page.evaluate(() => performance.getEntriesByName("lap:first-frame").length)).toBe(0);
    await expect(page.locator("[data-entry]")).toBeVisible();
    await expect(page.locator("#grid h1")).toBeVisible();
  });

  test("the text reads while loading", async ({ page }) => {
    // The cap is held off too, so the page is still loading for as long as axe takes.
    await page.addInitScript(() => {
      const real = window.setTimeout;
      window.setTimeout = ((f: TimerHandler, ms?: number, ...a: unknown[]) => real(f, ms === 3000 ? 60_000 : ms, ...a)) as typeof window.setTimeout;
    });
    const release = await hold(page, TRACK);
    await page.goto(LAP);
    await running(page);
    await expect(page.locator("#grid h1")).toBeVisible();
    await revealed(page);
    expect(await axe(page)).toEqual([]);
    expect(await scene(page)).toBe("loading");
    release();
    await expect.poll(() => scene(page), { timeout: 90_000 }).toBe("ready");
  });
});

test.describe("the screens and their models", () => {
  test("a model that comes after the screens still gets its recording", async ({ page }) => {
    test.slow();
    const release = await hold(page, "**/{camera,car-light}.glb");
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.screens() !== null), { timeout: 90_000 }).toBe(true);
    release();
    await settled(page);
    for (const stop of ["vehicle-counter", "lap-delta", "f1-simulator"] as const) {
      await page.evaluate((id) => document.getElementById(id)!.scrollIntoView({ behavior: "instant" }), stop);
      await expect.poll(() => page.evaluate((s) => window.__lap!.screens()![s].drawn, stop), { timeout: 90_000 }).toBeGreaterThan(0);
    }
    await expect.poll(() => page.evaluate(() => window.__lap!.tower()?.rows.length ?? 0), { timeout: 90_000 }).toBeGreaterThan(0);
  });

  test("a file of the first chapter that never answers doesn't keep the screens dark", async ({ page }) => {
    await page.route(TRACK, () => undefined);
    await page.goto(LAP);
    await running(page);
    await expect.poll(() => page.evaluate(() => window.__lap!.screens() !== null), { timeout: 90_000 }).toBe(true);
  });
});

test.describe("the projects' places", () => {
  const place = (page: Page) => page.evaluate(() => window.__lap!.set()?.place ?? null);
  const go = (page: Page, id: string) => page.evaluate((id) => document.getElementById(id)!.scrollIntoView({ behavior: "instant" }), id);

  test("each sector stands in its own, and the paddock in none", async ({ page }) => {
    await page.goto(LAP);
    await running(page);
    for (const stop of ["lap-delta", "vehicle-counter", "f1-simulator"]) {
      await go(page, stop);
      await page.evaluate(() => scrollBy({ top: innerHeight, behavior: "instant" }));
      await expect.poll(() => place(page), { timeout: 90_000 }).toBe(stop);
    }
    await go(page, "paddock");
    await page.evaluate(() => scrollBy({ top: innerHeight, behavior: "instant" }));
    await expect.poll(() => place(page), { timeout: 90_000 }).toBeNull();
  });

  test("the lap runs without them when they don't come", async ({ page }) => {
    await page.route("**/assets/places-*.js", (r) => r.abort());
    await page.goto(LAP);
    await running(page);
    await settled(page);
    await go(page, "lap-delta");
    await expect.poll(() => page.evaluate(() => window.__lap!.screens()?.["lap-delta"].drawn ?? 0), { timeout: 90_000 }).toBeGreaterThan(0);
    expect(await place(page)).toBeNull();
  });
});

/** Scrolls half a screen a second, up and down the lap (or its first `screens`), until `done` holds in the
    page (or time runs out). */
const driveUntil = (page: Page, done: string, seconds: number, screens = Infinity) =>
  page.evaluate(
    ([done, seconds, screens]) =>
      new Promise<boolean>((resolve) => {
        const ok = new Function(`return (${done});`) as () => boolean;
        const start = performance.now();
        let last = start;
        let way = 1;
        const step = (now: number) => {
          if (ok()) return resolve(true);
          if (now - start > seconds * 1000) return resolve(false);
          const max = Math.min(document.documentElement.scrollHeight - innerHeight, (screens ?? Infinity) * innerHeight);
          if (scrollY >= max - 1) way = -1;
          else if (scrollY <= 1) way = 1;
          scrollBy({ top: way * Math.max(1, (0.5 * innerHeight * (now - last)) / 1000), behavior: "instant" });
          last = now;
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    [done, seconds, Number.isFinite(screens) ? screens : null] as const,
  );
const sceneIn = (page: Page) => expect.poll(() => scene(page), { timeout: 90_000 }).toBe("ready");
const passes = (page: Page) => page.evaluate(() => window.__lap!.look().passes);
/** The canvas's drawing-buffer width against what the low tier draws at. */
const lowWidth = (page: Page) =>
  page.evaluate(() => {
    const gl = document.getElementById("gl") as HTMLCanvasElement;
    return Math.abs(gl.width - gl.clientWidth * Math.min(devicePixelRatio, 1.5));
  });

test.describe("the watchdog", () => {
  const AUTO = "/?force3d&still&watchdog";
  // Every moving frame taken as this slow (ms): so slow that ten of them are enough for each step down, as on a
  // device that really is. At 40 ms a step takes sixty, and a machine drawing two a second never gets through both.
  const CRAWL = 450;
  const onDesktop = () => test.skip(test.info().project.name !== "desktop", "the desktop starts at the med tier");
  // It judges 60 moving frames at a time, so these run in the small window.
  test.beforeEach(() => test.slow());

  test("a struggling device drops to the low tier", async ({ page }) => {
    onDesktop();
    await page.setViewportSize(SMALL);
    await page.goto(`${AUTO}=${CRAWL}`);
    await running(page);
    await sceneIn(page);
    expect(await driveUntil(page, '__lap.tier === "low"', 60)).toBe(true);
    const now = await passes(page);
    for (const off of ["dof", "streaks", "dirt"] as const) expect(now).not.toContain(off);
    expect(now).toContain("bloom");
    expect(await lowWidth(page)).toBeLessThanOrEqual(1);
    // The change itself made no shader, and the floor's mirror took the new size.
    const { late, mirror, width } = await page.evaluate(() => ({ late: window.__lap!.lateCompiles, mirror: window.__lap!.set().mirror, width: (document.getElementById("gl") as HTMLCanvasElement).width }));
    expect(late).toEqual([]);
    expect(mirror).toBe(Math.round(width * 0.25));
  });

  test("the lap a visitor gets, with no flags, watches itself", async ({ page }) => {
    onDesktop();
    await page.setViewportSize(SMALL);
    await page.goto("/");
    await running(page);
    await sceneIn(page);
    expect(await page.evaluate(() => window.__lap!.tier)).toBe("med");
    // Nothing is pretended here: the software renderer really is this slow.
    expect(await driveUntil(page, '__lap.tier === "low"', 60)).toBe(true);
  });

  test("a drop never shows an empty canvas", async ({ page }) => {
    onDesktop();
    await page.setViewportSize(SMALL);
    await page.goto(`${AUTO}=${CRAWL}`);
    await running(page);
    await sceneIn(page);
    // Read after the lap's own callback, in the frame its tier changes: what the visitor is about to see.
    await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      const step = () => {
        if (window.__lap!.tier !== "low") return requestAnimationFrame(step);
        ctx.drawImage(document.getElementById("gl") as HTMLCanvasElement, 0, 0, 32, 32);
        (window as unknown as { __atDrop: number }).__atDrop = Math.max(...ctx.getImageData(0, 0, 32, 32).data.filter((_, i) => i % 4 !== 3));
      };
      requestAnimationFrame(step);
    });
    expect(await driveUntil(page, "window.__atDrop !== undefined", 60, 0.4)).toBe(true);
    expect(await page.evaluate(() => (window as unknown as { __atDrop: number }).__atDrop)).toBeGreaterThan(40);
  });

  test("a drop from high keeps the depth of field", async ({ page }) => {
    onDesktop();
    await page.setViewportSize(SMALL);
    await page.goto(`${AUTO}=${CRAWL}&q=high`);
    await running(page);
    await expect.poll(() => passes(page), { timeout: 90_000 }).toContain("streaks");
    expect(await driveUntil(page, '__lap.tier === "med"', 60)).toBe(true);
    await expect.poll(() => passes(page), { timeout: 90_000 }).toEqual(expect.arrayContaining(["dof", "streaks", "dirt"]));
  });

  test("the lightest tier failing offers the basic page, once a visit", async ({ page }) => {
    const size = page.viewportSize()!;
    await page.setViewportSize(SMALL);
    await page.goto(`${AUTO}=${CRAWL}&q=min`);
    await running(page);
    await sceneIn(page);
    const notice = page.locator("[data-slow]");
    await expect(notice).toBeHidden();
    expect(await driveUntil(page, '!document.querySelector("[data-slow]").hidden', 60)).toBe(true);
    await page.setViewportSize(size);
    await expect(notice).toBeVisible();
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    const chapter = await page.evaluate(() => document.querySelectorAll("#track > section.stop")[window.__lap!.chapter].id);
    await expect(notice.locator("a")).toHaveAttribute("href", `basic.html#${chapter}`);
    // On screen, clear of the header's own controls.
    const box = (await notice.boundingBox())!;
    const hud = await page.locator(".hud").evaluate((h) => h.getBoundingClientRect().bottom);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y).toBeGreaterThanOrEqual(hud);
    // The drive ends anywhere: on to where that chapter's words stand in full.
    await goTo(page, PANELS.find((p) => p.stop === chapter)!.t);
    await revealed(page);
    expect(await axe(page)).toEqual([]);
    // By keyboard, staying lands back in the chapter being read, not on the link just turned down.
    await notice.locator("[data-stay]").focus();
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe(chapter);
    await expect(notice).toBeHidden();
    await page.setViewportSize(SMALL);
    await page.reload();
    await running(page);
    await sceneIn(page);
    // Its window filled and judged again, this visit has had the offer: 60 more moving frames show nothing.
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await driveUntil(page, "(window.__from ??= __lap.frames, __lap.frames - window.__from > 200)", 40);
    await expect(notice).toBeHidden();
  });

  test("without the flag, a test's own tier is left alone", async ({ page }) => {
    onDesktop();
    await page.setViewportSize(SMALL);
    await page.goto("/?force3d&still");
    await running(page);
    await sceneIn(page);
    await driveUntil(page, "(window.__from ??= __lap.frames, __lap.frames - window.__from > 90)", 40);
    expect(await page.evaluate(() => window.__lap!.tier)).toBe("med");
  });

  test("a drop frees what it replaces, and a lost context comes back at the dropped tier", async ({ page }) => {
    onDesktop();
    await page.setViewportSize(SMALL);
    await page.goto(`${AUTO}=40`);
    await running(page);
    await settled(page);
    await expect.poll(() => passes(page), { timeout: 90_000 }).toContain("dirt");
    // The other chapters' reflections come one by one while the lap rests, each with its shapes: all in first,
    // so none arrives between the two counts.
    await expect.poll(() => page.evaluate(() => window.__lap!.set().studios), { timeout: 60_000 }).toBe(STUDIOS);
    // The same view before and after: the low tier's chain has fewer targets than the one it replaces, so
    // anything the old one left behind would show as more.
    const atGrid = async () => {
      await page.evaluate(() => (scrollTo({ top: 0, behavior: "instant" }), window.__lap!.redraw()));
      await atRest(page);
      return page.evaluate(() => ({ tier: window.__lap!.tier, ...window.__lap!.info() }));
    };
    await driveUntil(page, "scrollY > innerHeight / 3", 20, 0.4);
    const before = await atGrid();
    expect(before.tier).toBe("med");
    expect(await driveUntil(page, '__lap.tier === "low"', 60, 0.4)).toBe(true);
    const after = await atGrid();
    expect(after.textures).toBeLessThan(before.textures);
    expect(after.geometries).toBeLessThanOrEqual(before.geometries);

    await page.evaluate(() => {
      const ext = (document.getElementById("gl") as HTMLCanvasElement).getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
      (window as unknown as { __lose: WEBGL_lose_context }).__lose = ext;
      ext.loseContext();
    });
    await page.waitForTimeout(300);
    const frames = await page.evaluate(() => window.__lap!.frames);
    await page.evaluate(() => (window as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext());
    await expect.poll(() => page.evaluate(() => window.__lap!.frames), { timeout: 15_000 }).toBeGreaterThan(frames);
    expect(await page.evaluate(() => window.__lap!.tier)).toBe("low");
    expect(await lowWidth(page)).toBeLessThanOrEqual(1);
  });
});

test.describe("the startup screen", () => {
  const FIRST = "/?force3d&q=min&intro";
  const intro = (page: Page) => page.evaluate(() => document.documentElement.dataset.intro);
  const gone = (page: Page) => expect.poll(() => intro(page), { timeout: 15_000 }).toBeUndefined();

  test("its words and its buttons never touch, on any screen", async ({ page }) => {
    await page.goto(FIRST);
    await expect(page.locator("[data-enter=off]")).toBeVisible();
    const touching: string[] = [];
    for (const [width, height] of [[844, 390], [667, 375], [568, 320], [390, 664], [390, 844], [375, 553], [320, 568], [768, 1024], [1024, 600], [1440, 900], [1920, 600], [2560, 1440]]) {
      await page.setViewportSize({ width, height });
      const found = await page.evaluate(() => {
        const box = (s: string) => ({ s, ...document.querySelector(s)!.getBoundingClientRect().toJSON() }) as DOMRect & { s: string };
        const all = [".hud", ".intro-role", ".revs", ".intro-name", "[data-enter=on]", "[data-enter=off]"].map(box);
        const out = all.filter((a) => a.top < 0 || a.bottom > innerHeight).map((a) => `${a.s} is cut off`);
        for (const [i, a] of all.entries())
          // (The name's line is tighter than its letters are tall: its box touches nothing they do.)
          for (const b of all.slice(i + 1)) if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) out.push(`${a.s} on ${b.s}`);
        return out;
      });
      touching.push(...found.map((f) => `${width}x${height}: ${f}`));
    }
    expect(touching).toEqual([]);
  });

  test("covers the lap until the visitor starts, with the ways out on it", async ({ page }) => {
    await page.goto(FIRST);
    await running(page);
    await expect(page.locator(".intro-name")).toBeVisible();
    await expect(page.locator(".hud .basic-link")).toBeInViewport();
    await expect(page.locator("[data-entry]")).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => page.locator("[data-revs]").evaluate((e) => e.style.getPropertyValue("--lit")), { timeout: 20_000 }).toBe("15");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect.poll(() => axe(page)).toEqual([]);
    expect(await intro(page)).toBe("");
    await page.locator("[data-enter=off]").click();
    await gone(page);
    await expect(page.locator(".intro")).toBeHidden();
    await expect(page.locator("#grid h1")).toBeInViewport();
  });

  test("waits for the choice: the wheel and the scroll keys point at it, the keyboard's focus goes past it, and an address into the lap never has it", async ({ page }) => {
    test.slow(); // the lap loads three times
    await page.goto(FIRST);
    await running(page);
    const card = page.locator("[data-entry]");
    await expect(card).toBeVisible({ timeout: 20_000 });
    await card.evaluate((c) => c.addEventListener("animationstart", () => (c.dataset.nudged = "")));
    await page.mouse.move(200, 200);
    await page.mouse.wheel(0, 400);
    await page.keyboard.press("PageDown");
    await expect(card).toHaveAttribute("data-nudged", "");
    await page.waitForTimeout(500);
    expect([await intro(page), await page.evaluate(() => scrollY)]).toEqual(["", 0]);
    // The scroll bar, or a tool that scrolls for the visitor.
    await page.evaluate(() => scrollTo(0, 300));
    await gone(page);
    await page.goto("about:blank");
    await page.goto(FIRST);
    await running(page);
    await page.locator("#grid a").first().focus();
    await gone(page);
    await page.goto("about:blank");
    await page.goto(`${FIRST}#paddock`);
    await running(page);
    expect(await intro(page)).toBeUndefined();
  });

  test("asks again on every visit, and what was chosen before stands for one who goes past it", async ({ page }) => {
    test.slow(); // the lap loads three times
    const toggle = page.locator("[data-sound]");
    await page.goto(FIRST);
    await running(page);
    await page.locator("[data-enter=on]").click({ timeout: 20_000 });
    await gone(page);
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await running(page);
    await expect(page.locator("[data-entry]")).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    expect(await intro(page)).toBe("");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await page.locator("#grid a").first().focus();
    await gone(page);
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-entry]")).toBeHidden();
    await page.reload();
    await running(page);
    await page.locator("[data-enter=off]").click({ timeout: 20_000 });
    await gone(page);
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(await page.evaluate(() => localStorage.getItem("lap-sound"))).toBe("off");
  });
});

test("no button has both an outline and round corners: the first one drawn stalls a phone's graphics", async ({ page }) => {
  // About a tenth of a second at the first project, measured; with either alone there is none.
  await page.goto(LAP);
  await running(page);
  const both = await page.evaluate(() =>
    [...document.querySelectorAll(".pill")].filter((el) => {
      const s = getComputedStyle(el);
      return parseFloat(s.borderTopLeftRadius) > 0 && (parseFloat(s.borderTopWidth) > 0 || s.boxShadow.includes("inset"));
    }).map((el) => el.textContent!.trim()),
  );
  expect(await page.locator(".pill").count()).toBeGreaterThan(6);
  expect(both).toEqual([]);
});
