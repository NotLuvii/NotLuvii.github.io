/**
 * A listening preview of the lap's sound: one steady 45 s scroll from the grid to the finish, as
 * tools/lap-tour.mjs films it, with sound started at the grid, recorded straight from the page's audio
 * (no speakers, no microphone). Needs the built site running, e.g. `npm run build && npm run preview`.
 *
 *   node tools/sound-tour.mjs <baseURL> <outDir> [query]
 *   LAP_CHANNEL=msedge node tools/sound-tour.mjs http://localhost:4173 docs/previews/phase-6
 *
 * Writes <outDir>/sound-tour.webm (audio only, Opus) and prints the moments heard along the way. How it
 * listens: an init script wraps AudioNode.prototype.connect so that anything connected to a context's
 * speakers is also connected to a MediaStreamAudioDestinationNode, which a MediaRecorder records. The
 * site's own code is untouched.
 */
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [, , baseURL, outDir, query = ""] = process.argv;
if (!baseURL || !outDir) throw new Error("usage: sound-tour.mjs <baseURL> <outDir> [query, e.g. &q=med]");
mkdirSync(outDir, { recursive: true });

const VIEWPORT = { width: 1440, height: 900 };
const TOUR_SECONDS = 45;
/** How long to keep recording at the finish, for the arpeggio and the room to ring out. */
const TAIL_SECONDS = 4;
const channel = process.env.LAP_CHANNEL || undefined;
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
const gpu = channel || executablePath ? ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])] : [];
const browser = await chromium.launch({ channel, executablePath, args: gpu });
const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: "dark", reducedMotion: "no-preference" });
const page = await ctx.newPage();

// The tap: whatever reaches a context's speakers also reaches a stream the page can record
// (window.__soundTap, the stream of the first context that made a sound).
await page.addInitScript(() => {
  const connect = AudioNode.prototype.connect;
  const taps = new WeakMap();
  AudioNode.prototype.connect = function (dest, ...rest) {
    const out = connect.call(this, dest, ...rest);
    if (dest instanceof AudioDestinationNode) {
      let tap = taps.get(this.context);
      if (!tap) {
        tap = this.context.createMediaStreamDestination();
        taps.set(this.context, tap);
        window.__soundTap ??= tap.stream;
      }
      connect.call(this, tap);
    }
    return out;
  };
});

await page.goto(`${baseURL.replace(/\/$/, "")}/?force3d${query}`, { waitUntil: "networkidle" });
await page.waitForSelector("html[data-lap=running]", { timeout: 30_000 });
// The veil over the scene has gone.
await page.waitForFunction(() => document.querySelector("[data-veil]").hidden, null, { timeout: 30_000 });
await page.waitForFunction(() => window.__lap.t === window.__lap.target && window.__lap.velocity === 0, null, { timeout: 30_000 });
// Start with sound, as a visitor does: the card's button, a real click.
await page.locator("[data-enter=on]").click();
await page.waitForFunction(() => window.__lap.sound.state === "running" && !!window.__soundTap, null, { timeout: 15_000 });
const recording = await page.evaluate(
  ({ seconds, tail }) =>
    new Promise((done) => {
      const rec = new MediaRecorder(window.__soundTap, { mimeType: "audio/webm;codecs=opus" });
      const parts = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.onstop = async () => {
        const bytes = new Uint8Array(await new Blob(parts, { type: "audio/webm" }).arrayBuffer());
        let bin = "";
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        done(btoa(bin));
      };
      rec.start(1000);
      // The same steady scroll as the lap tour's video.
      const end = document.documentElement.scrollHeight - innerHeight;
      const t0 = performance.now();
      const step = (now) => {
        const f = Math.min(1, (now - t0) / (seconds * 1000));
        scrollTo({ top: end * f, behavior: "instant" });
        if (f < 1) requestAnimationFrame(step);
        else setTimeout(() => rec.stop(), tail * 1000);
      };
      requestAnimationFrame(step);
    }),
  { seconds: TOUR_SECONDS, tail: TAIL_SECONDS },
);
const webm = Buffer.from(recording, "base64");
writeFileSync(join(outDir, "sound-tour.webm"), webm);
const heard = await page.evaluate(() => ({ cues: window.__lap.sound.cues, peakMax: window.__lap.sound.peakMax }));
await browser.close();
console.log(`sound-tour.webm (${(webm.length / 1024).toFixed(0)} KB) in ${outDir}; heard ${JSON.stringify(heard.cues)}, loudest peak ${heard.peakMax.toFixed(3)}`);
