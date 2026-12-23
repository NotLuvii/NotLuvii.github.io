/**
 * A pacing preview of the 3D lap: a still at the start and the middle (the reading moment) of every
 * stop, and a video of one steady scroll from the top to the bottom. Needs the built site running,
 * e.g. `npm run build && npm run preview`.
 *
 *   node tools/lap-tour.mjs <baseURL> <outDir> [query]
 *   node tools/lap-tour.mjs http://localhost:4173 test-results/lap-tour
 *   LAP_CHANNEL=msedge node tools/lap-tour.mjs http://localhost:4173 docs/previews/phase-4 "&q=med"
 *
 * Writes <outDir>/<n>-<stop>-start.png and <n>-<stop>-mid.png (1440×900), <outDir>/contact-sheet.png
 * (the stills in stop order, 4 across, each labelled) and <outDir>/tour.webm (45 s). Playwright's bundled Chromium draws WebGL in software; for real frame rates point it at a
 * browser that uses the GPU: PW_CHROMIUM_PATH=<path to chrome> or LAP_CHANNEL=msedge (or chrome).
 */
import { chromium } from "@playwright/test";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const [, , baseURL, outDir, query = ""] = process.argv;
if (!baseURL || !outDir) throw new Error("usage: lap-tour.mjs <baseURL> <outDir> [query, e.g. &q=med]");
mkdirSync(outDir, { recursive: true });

const VIEWPORT = { width: 1440, height: 900 };
const TOUR_SECONDS = 45;
const channel = process.env.LAP_CHANNEL || undefined;
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
// A real browser (by channel or path) is asked to draw with the GPU, even headless.
const gpu = channel || executablePath ? ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])] : [];
const browser = await chromium.launch({ channel, executablePath, args: gpu });
const url = (hash = "") => `${baseURL.replace(/\/$/, "")}/?force3d${query}${hash}`;

/** Waits until the lap is drawing, its props and photos have arrived, the passes that load after the first
    frame (depth of field, streaks) are in, and the camera has come to rest on the scroll position (the
    speed readout then reads 0 within 100 ms). */
async function settled(page) {
  await page.waitForSelector("html[data-lap=running]", { timeout: 30_000 });
  // The veil over the scene has gone.
  await page.waitForFunction(() => document.querySelector("[data-veil]").hidden, null, { timeout: 30_000 });
  await page.waitForFunction(() => window.__lap.props !== "loading" && window.__lap.surfaces !== "loading", null, { timeout: 60_000 });
  // The passes have stopped arriving: the same list for a whole second.
  await page.waitForFunction(
    () => {
      const now = window.__lap.look().passes.join();
      if (window.__passes !== now) [window.__passes, window.__passesAt] = [now, performance.now()];
      return performance.now() - window.__passesAt > 1000;
    },
    null,
    { timeout: 30_000, polling: 100 },
  );
  await page.waitForFunction(() => window.__lap.t === window.__lap.target && window.__lap.velocity === 0, null, { timeout: 30_000 });
  await page.waitForTimeout(250);
  // No text partway through fading up as its chapter arrives (src/lap/reveal.ts).
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.id === "reveal" && a.playState === "running"), null, { timeout: 10_000 });
}

// ── Stills: each stop's first screen (a deep link) and the middle of its scroll (its reading moment) ──
const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "no-preference" });
const page = await ctx.newPage();
await page.goto(url(), { waitUntil: "networkidle" });
await settled(page);
const stops = await page.$$eval("#track .stop", (els) => els.map((e) => e.id));
const stills = [];
for (const [i, id] of stops.entries()) {
  const n = String(i + 1).padStart(2, "0");
  await page.goto(url(`#${id}`), { waitUntil: "networkidle" });
  await settled(page);
  await page.screenshot({ path: join(outDir, `${n}-${id}-start.png`) });
  // Halfway through the stop's scroll is halfway through its chapter (progress is mapped section by
  // section), which is where each chapter frames its landmark.
  await page.evaluate((id) => {
    const tops = [...document.querySelectorAll("#track .stop")].map((s) => s.getBoundingClientRect().top + scrollY);
    const end = document.documentElement.scrollHeight - innerHeight;
    const i = tops.findIndex((_, k) => document.querySelectorAll("#track .stop")[k].id === id);
    const next = i + 1 < tops.length ? tops[i + 1] : end;
    scrollTo({ top: Math.min(end, (tops[i] + next) / 2), behavior: "instant" });
  }, id);
  await settled(page);
  await page.screenshot({ path: join(outDir, `${n}-${id}-mid.png`) });
  stills.push(`${n}-${id}-start.png`, `${n}-${id}-mid.png`);
}
await ctx.close();

// ── The contact sheet: the stills in stop order, 4 across, each with its name under it ──
const TILE = { width: 480, height: 300, label: 28 };
const escape = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const tiles = await Promise.all(
  stills.map(async (f, i) => {
    const label = Buffer.from(
      `<svg width="${TILE.width}" height="${TILE.label}"><rect width="100%" height="100%" fill="#111"/><text x="8" y="19" font-family="Segoe UI, sans-serif" font-size="15" fill="#ddd">${escape(f.replace(".png", ""))}</text></svg>`,
    );
    const still = await sharp(join(outDir, f)).resize(TILE.width, TILE.height).png().toBuffer();
    return [
      { input: still, left: (i % 4) * TILE.width, top: Math.floor(i / 4) * (TILE.height + TILE.label) },
      { input: label, left: (i % 4) * TILE.width, top: Math.floor(i / 4) * (TILE.height + TILE.label) + TILE.height },
    ];
  }),
);
await sharp({ create: { width: 4 * TILE.width, height: Math.ceil(stills.length / 4) * (TILE.height + TILE.label), channels: 3, background: "#111" } })
  .composite(tiles.flat())
  .png()
  .toFile(join(outDir, "contact-sheet.png"));

// ── The video: one steady scroll from the top to the bottom ──
const videoDir = join(outDir, ".video");
const rec = await browser.newContext({
  viewport: VIEWPORT,
  deviceScaleFactor: 1,
  colorScheme: "dark",
  reducedMotion: "no-preference",
  recordVideo: { dir: videoDir, size: VIEWPORT },
});
const tour = await rec.newPage();
await tour.goto(url(), { waitUntil: "networkidle" });
await settled(tour);
await tour.waitForTimeout(1000);
await tour.evaluate(
  (seconds) =>
    new Promise((done) => {
      const end = document.documentElement.scrollHeight - innerHeight;
      const t0 = performance.now();
      const step = (now) => {
        const f = Math.min(1, (now - t0) / (seconds * 1000));
        scrollTo({ top: end * f, behavior: "instant" });
        if (f < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    }),
  TOUR_SECONDS,
);
await settled(tour);
await tour.waitForTimeout(1500);
await rec.close();
const [webm] = readdirSync(videoDir).filter((f) => f.endsWith(".webm"));
renameSync(join(videoDir, webm), join(outDir, "tour.webm"));
rmSync(videoDir, { recursive: true, force: true });

await browser.close();
console.log(`${stills.length} stills, contact-sheet.png and tour.webm in ${outDir}`);
