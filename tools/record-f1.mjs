/* Records the F1 Driver Performance Indicator's race replay for the pit lane's big screen: the track map
   with its timing, then the chase camera, then the trackside one. It plays that project's own page and
   steps its own clock, so nothing on screen is drawn here.
   node tools/record-f1.mjs <the project's docs folder> */
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { mkdirSync, readFile, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import sharp from "sharp";

const [, , root] = process.argv;
if (!root) throw new Error("Which folder holds the F1 project's page?");
const OUT = "public/sequences/f1";
const SIZE = [1280, 720];
/** Each shot: the view or camera to press, how many frames, the race time it starts at, seconds a frame. */
const SHOTS = [
  { press: ["Track map"], frames: 16, from: 1, step: 2.6 },
  { press: ["Onboard", "Chase"], frames: 26, from: 43, step: 0.22 },
  { press: ["TV"], frames: 24, from: 50, step: 0.2 },
];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };

const server = createServer((q, r) => {
  const file = join(root, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
  readFile(file, (e, data) => {
    r.writeHead(e ? 404 : 200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    r.end(data);
  });
}).listen(4190);
const browser = await chromium.launch({ channel: "msedge", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1080, height: 608 }, deviceScaleFactor: 2, colorScheme: "dark" });
await page.goto("http://localhost:4190/");
// Keep hold of the replay the page makes, to step its clock.
await page.evaluate(() => {
  const draw = Replay.ReplayView.prototype.draw;
  Replay.ReplayView.prototype.draw = function (...a) {
    window.__view = this;
    return draw.apply(this, a);
  };
});
await page.waitForTimeout(1500);
await page.click("#go");
await page.waitForFunction(() => window.__view?.endT, null, { timeout: 60000 });
await page.waitForTimeout(1500);
await page.evaluate(() => window.__view.pause());

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/desktop`, { recursive: true });
const moments = [];
let n = 0;
for (const shot of SHOTS) {
  for (const label of shot.press) await page.evaluate((l) => [...document.querySelectorAll("#replay button")].find((b) => b.textContent.trim() === l).click(), label);
  await page.waitForTimeout(2500);
  const onboard = await page.locator(".ob-screen").isVisible();
  if (!onboard) await page.evaluate(() => document.getElementById("replay").scrollIntoView({ block: "start" }));
  moments.push([n, n + shot.frames]);
  // The cameras ease after the car, so they get a run-up.
  for (let i = -20; i < shot.frames; i++) {
    await page.evaluate((T) => window.__view.seekTime(T), shot.from + i * shot.step);
    await page.waitForTimeout(16);
    if (i < 0) continue;
    const png = onboard ? await page.locator(".ob-screen").screenshot() : await page.screenshot();
    await sharp(png).resize(...SIZE, { fit: "cover" }).webp({ quality: 62 }).toFile(`${OUT}/desktop/${String(++n).padStart(3, "0")}.webp`);
  }
}
writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ app: "f1", recordedAt: new Date().toISOString(), desktop: { width: SIZE[0], height: SIZE[1], frames: n, moments } }, null, 1) + "\n");
await browser.close();
server.close();
console.log(`${n} frames`);
