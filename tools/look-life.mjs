/**
 * The look between chapters and at rest. A strip across three chapter lines (scam detector → résumé
 * analyzer → vehicle counter → pit lane): five frames per line, from the middle of one chapter to the
 * middle of the next, so the blend shows. Then a 6-second clip with the camera at rest in the vehicle
 * counter, where the drizzle, the mist, the clouds and the flicker are strongest. Needs the built site
 * running (`npm run build && npm run preview`); draws with the GPU through Edge unless LAP_CHANNEL or
 * PW_CHROMIUM_PATH say otherwise.
 *
 *   node tools/look-life.mjs <baseURL> <outDir>
 *   node tools/look-life.mjs http://localhost:4173 docs/previews/phase-4b
 *
 * Writes <outDir>/blend-strip.png (15 labelled frames, 5 across, the text hidden) and <outDir>/rest.webp
 * (an animated 960×600 still of 6 s at rest, with the text).
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const [, , baseURL, outDir] = process.argv;
if (!baseURL || !outDir) throw new Error("usage: look-life.mjs <baseURL> <outDir>");
mkdirSync(outDir, { recursive: true });

const VIEWPORT = { width: 1440, height: 900 };
const channel = process.env.PW_CHROMIUM_PATH ? undefined : process.env.LAP_CHANNEL || "msedge";
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
const browser = await chromium.launch({ channel, executablePath, args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])] });
const url = (query = "", hash = "") => `${baseURL.replace(/\/$/, "")}/?force3d&q=med${query}${hash}`;

/** Waits for the lap to draw with everything loaded: props, photos, surfaces, and every pass. */
async function ready(page) {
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
}

/** Scrolls to a point `f` of the way through a chapter's section and waits for the camera to rest there. */
async function goTo(page, id, f) {
  const from = await page.evaluate(() => window.__lap.target);
  await page.evaluate(
    ([id, f]) => {
      const s = document.getElementById(id);
      const top = s.getBoundingClientRect().top + scrollY;
      const next = s.nextElementSibling ? s.nextElementSibling.getBoundingClientRect().top + scrollY : document.documentElement.scrollHeight;
      scrollTo({ top: Math.min(document.documentElement.scrollHeight - innerHeight, top + f * (next - top)), behavior: "instant" });
    },
    [id, f],
  );
  await page.waitForFunction((from) => window.__lap.target !== from, from, { timeout: 5_000 }).catch(() => {});
  await page.waitForFunction(() => window.__lap.t === window.__lap.target && window.__lap.velocity === 0, null, { timeout: 30_000 });
  await page.waitForTimeout(500);
  // No text partway through fading up as its chapter arrives (src/lap/reveal.ts).
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.id === "reveal" && a.playState === "running"), null, { timeout: 10_000 });
}

// The strip: the text hidden, the clock still (so each frame is the blend alone).
{
  const page = await (await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "no-preference" })).newPage();
  await page.goto(url("&clean&still"), { waitUntil: "networkidle" });
  await ready(page);
  await page.addStyleTag({ content: "#track { visibility: hidden !important; }" });
  const LINES = [
    ["scam-detection", "resume-analyzer"],
    ["resume-analyzer", "vehicle-counter"],
    ["vehicle-counter", "pit-lane"],
  ];
  const TILE = { width: 384, height: 240, label: 28 };
  const tiles = [];
  let row = 0;
  for (const [a, b] of LINES) {
    const shots = [
      [a, 0.5],
      [a, 0.75],
      [b, 0],
      [b, 0.25],
      [b, 0.5],
    ];
    for (const [col, [id, f]] of shots.entries()) {
      await goTo(page, id, f);
      const look = await page.evaluate(() => window.__lap.look());
      const still = await sharp(await page.screenshot()).resize(TILE.width, TILE.height).png().toBuffer();
      const share = look.from === look.to ? look.from : `${look.from} → ${look.to} ${Math.round(look.blend * 100)}%`;
      const caption = Buffer.from(
        `<svg width="${TILE.width}" height="${TILE.label}"><rect width="100%" height="100%" fill="#111"/><text x="8" y="19" font-family="Segoe UI, sans-serif" font-size="13" fill="#ddd">${id} ${Math.round(f * 100)}% · ${share}</text></svg>`,
      );
      const left = col * TILE.width;
      const top = row * (TILE.height + TILE.label);
      tiles.push({ input: still, left, top }, { input: caption, left, top: top + TILE.height });
    }
    row++;
  }
  await sharp({ create: { width: 5 * TILE.width, height: LINES.length * (TILE.height + TILE.label), channels: 3, background: "#111" } })
    .composite(tiles)
    .png()
    .toFile(join(outDir, "blend-strip.png"));
  await page.context().close();
}

// The rest clip: the clock running, the camera still, 6 s, as an animated WebP (a frame every quarter
// second, each shown for as long as it really took).
{
  const page = await (await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "no-preference" })).newPage();
  await page.goto(url(), { waitUntil: "networkidle" });
  await ready(page);
  await goTo(page, "vehicle-counter", 0.5);
  const frames = [];
  const delays = [];
  const began = Date.now();
  let at = began;
  while (Date.now() - began < 6000) {
    frames.push(await sharp(await page.screenshot()).resize(960, 600).png().toBuffer());
    await page.waitForTimeout(Math.max(0, 250 - (Date.now() - at)));
    const now = Date.now();
    delays.push(now - at);
    at = now;
  }
  await sharp(frames, { join: { animated: true } }).webp({ delay: delays, loop: 0, quality: 80 }).toFile(join(outDir, "rest.webp"));
  await page.context().close();
}
await browser.close();
console.log(`blend-strip.png and rest.webp in ${outDir}`);
