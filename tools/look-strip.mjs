/**
 * The look, built up a pass at a time, at one stop's reading moment (the middle of its scroll): no passes,
 * then tone mapping, bloom, grain and vignette, depth of field, chromatic aberration, streaks and dirt (all
 * ungraded, ?grade=none), then the full look with the chapter's grade. With --warp instead: a frame caught
 * mid-warp, crossing into the stop at speed. Needs the built site running (`npm run build && npm run
 * preview`); draws with the GPU through Edge unless LAP_CHANNEL or PW_CHROMIUM_PATH say otherwise.
 *
 *   node tools/look-strip.mjs <baseURL> <outDir> <stop> [--warp]
 *   node tools/look-strip.mjs http://localhost:4173 docs/previews/phase-4 vehicle-counter
 *
 * Writes <outDir>/look-<stop>.png (8 labelled frames, 4 across) or <outDir>/warp-<stop>.png (1440×900).
 * The text is hidden, so the frame shows only the scene.
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const args = process.argv.slice(2);
const warp = args.includes("--warp");
const [baseURL, outDir, stop] = args.filter((a) => a !== "--warp");
if (!baseURL || !outDir || !stop) throw new Error("usage: look-strip.mjs <baseURL> <outDir> <stop> [--warp]");
mkdirSync(outDir, { recursive: true });

const VIEWPORT = { width: 1440, height: 900 };
const channel = process.env.PW_CHROMIUM_PATH ? undefined : process.env.LAP_CHANNEL || "msedge";
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
const browser = await chromium.launch({ channel, executablePath, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])] });
const page = await (await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "no-preference" })).newPage();

/** The lap at q=med with these extra flags, everything loaded, the text hidden. */
async function open(query) {
  await page.goto(`${baseURL.replace(/\/$/, "")}/?force3d&clean&q=med${query}`, { waitUntil: "networkidle" });
  await page.waitForSelector("html[data-lap=running]", { timeout: 30_000 });
  // The veil over the scene has gone.
  await page.waitForFunction(() => document.querySelector("[data-veil]").hidden, null, { timeout: 30_000 });
  await page.waitForFunction(() => window.__lap.props !== "loading" && window.__lap.surfaces !== "loading", null, { timeout: 60_000 });
  await page.waitForFunction(
    () => {
      const now = window.__lap.look().passes.join();
      if (window.__passes !== now) [window.__passes, window.__passesAt] = [now, performance.now()];
      return performance.now() - window.__passesAt > 1000;
    },
    null,
    { timeout: 30_000, polling: 100 },
  );
  await page.addStyleTag({ content: "#track { visibility: hidden !important; }" });
}

/** Scrolls to a point `f` of the way through the stop's section (negative: before it) and waits for the
    camera to rest there. */
async function goTo(f) {
  const from = await page.evaluate(() => window.__lap.target);
  await page.evaluate(
    ([id, f]) => {
      const s = document.getElementById(id);
      const top = s.getBoundingClientRect().top + scrollY;
      const next = s.nextElementSibling ? s.nextElementSibling.getBoundingClientRect().top + scrollY : document.documentElement.scrollHeight;
      scrollTo({ top: Math.min(document.documentElement.scrollHeight - innerHeight, top + f * (next - top)), behavior: "instant" });
    },
    [stop, f],
  );
  // The scroll has registered (the lap has a new target), and the camera has come to rest on it.
  await page.waitForFunction((from) => window.__lap.target !== from, from, { timeout: 5_000 }).catch(() => {});
  await page.waitForFunction(() => window.__lap.t === window.__lap.target && window.__lap.velocity === 0, null, { timeout: 30_000 });
  await page.waitForTimeout(400);
  // No text partway through fading up as its chapter arrives (src/lap/reveal.ts).
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.id === "reveal" && a.playState === "running"), null, { timeout: 10_000 });
}

if (warp) {
  await open("");
  // At rest just before the line, then over it in one jump: the lap crosses at speed.
  await goTo(-0.15);
  await page.evaluate((id) => {
    const s = document.getElementById(id);
    scrollTo({ top: s.getBoundingClientRect().top + scrollY + innerHeight * 0.6, behavior: "instant" });
  }, stop);
  await page.waitForFunction(() => window.__lap.look().warp > 0.25, null, { timeout: 5_000, polling: "raf" });
  const strength = await page.evaluate(() => window.__lap.look().warp);
  await page.screenshot({ path: join(outDir, `warp-${stop}.png`) });
  console.log(`warp-${stop}.png at warp ${strength.toFixed(2)}`);
} else {
  const STEPS = [
    ["no passes", "&fx=none&grade=none"],
    ["tone mapping", "&fx=tone&grade=none"],
    ["+ bloom", "&fx=tone,bloom&grade=none"],
    ["+ grain, vignette", "&fx=tone,bloom,grain,vignette&grade=none"],
    ["+ depth of field", "&fx=tone,bloom,grain,vignette,dof&grade=none"],
    ["+ chromatic aberration", "&fx=tone,bloom,grain,vignette,dof,ca&grade=none"],
    ["+ streaks, dirt", "&fx=tone,bloom,grain,vignette,dof,ca,streaks,dirt&grade=none"],
    ["the full look, graded", ""],
  ];
  const TILE = { width: 480, height: 300, label: 28 };
  const tiles = [];
  for (const [i, [label, query]] of STEPS.entries()) {
    await open(query);
    await goTo(0.5);
    const still = await sharp(await page.screenshot()).resize(TILE.width, TILE.height).png().toBuffer();
    const caption = Buffer.from(
      `<svg width="${TILE.width}" height="${TILE.label}"><rect width="100%" height="100%" fill="#111"/><text x="8" y="19" font-family="Segoe UI, sans-serif" font-size="15" fill="#ddd">${i + 1}. ${label}</text></svg>`,
    );
    const left = (i % 4) * TILE.width;
    const top = Math.floor(i / 4) * (TILE.height + TILE.label);
    tiles.push({ input: still, left, top }, { input: caption, left, top: top + TILE.height });
  }
  await sharp({ create: { width: 4 * TILE.width, height: 2 * (TILE.height + TILE.label), channels: 3, background: "#111" } })
    .composite(tiles)
    .png()
    .toFile(join(outDir, `look-${stop}.png`));
  console.log(`look-${stop}.png in ${outDir}`);
}
await browser.close();
