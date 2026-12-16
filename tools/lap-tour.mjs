/**
 * A pacing preview of the 3D lap: a still at the start and the middle (the reading moment) of every
 * stop, and a video of one steady scroll from the top to the bottom. Needs the built site running,
 * e.g. `npm run build && npm run preview`.
 *
 *   node tools/lap-tour.mjs <baseURL> <outDir>
 *   node tools/lap-tour.mjs http://localhost:4173 test-results/lap-tour
 *
 * Writes <outDir>/<n>-<stop>-start.png and <n>-<stop>-mid.png (1440×900) and <outDir>/tour.webm
 * (45 s). Playwright's bundled Chromium draws WebGL in software; for real frame rates point it at a
 * browser that uses the GPU: PW_CHROMIUM_PATH=<path to chrome> or LAP_CHANNEL=msedge (or chrome).
 */
import { chromium } from "@playwright/test";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

const [, , baseURL, outDir] = process.argv;
if (!baseURL || !outDir) throw new Error("usage: lap-tour.mjs <baseURL> <outDir>");
mkdirSync(outDir, { recursive: true });

const VIEWPORT = { width: 1440, height: 900 };
const TOUR_SECONDS = 45;
const channel = process.env.LAP_CHANNEL || undefined;
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
// A real browser (by channel or path) is asked to draw with the GPU, even headless.
const gpu = channel || executablePath ? ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])] : [];
const browser = await chromium.launch({ channel, executablePath, args: gpu });
const url = (hash = "") => `${baseURL.replace(/\/$/, "")}/?force3d${hash}`;

/** Waits until the lap is drawing and the camera has come to rest on the scroll position (the speed
    readout then reads 0 within 100 ms). */
async function settled(page) {
  await page.waitForSelector("html[data-lap=running]", { timeout: 30_000 });
  await page.waitForFunction(() => window.__lap.t === window.__lap.target && window.__lap.velocity === 0, null, { timeout: 30_000 });
  await page.waitForTimeout(250);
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
console.log(`${stills.length} stills and tour.webm in ${outDir}`);
