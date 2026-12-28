/**
 * The lap's performance, measured on a local build with the real GPU (spec §9). Serve `dist` first, then:
 *
 *   node tools/perf.mjs <baseURL> <out.json> [--channel msedge|chrome] [--only <profile>] [--page <id>.html]
 *
 * `--page` measures a project's own page in place of the lap.
 *
 * Each profile runs in a fresh browser context with a cold cache, at `<base>/?perf` (no `force3d`, so the real
 * gate runs):
 *   phone-slow    Pixel 7, CPU slowed 4×, 150 ms latency, 1.6 Mbps down / 750 Kbps up (Lighthouse's mobile)
 *   phone         Pixel 7, CPU slowed 4×, no network throttling
 *   desktop-med   1440×900, no throttling
 *   desktop-high  the same at ?q=high
 * For each it records first contentful paint, the first frame (`lap:first-frame`, behind the veil), when the
 * scene comes in (`lap:scene-ready`), when the whole lap has loaded (the models and surfaces all
 * settled), the KB transferred up to each, and the frames drawn during 6 s of steady scrolling after that
 * (0.6 screen heights a second, driven in the page).
 * A desktop CPU slowed 4× stands in for a mid-range phone's CPU; its GPU does not.
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { summarize } from "./perf-stats.mjs";

const require = createRequire(process.cwd() + "/package.json");
const { chromium, devices } = require("@playwright/test");

const [base, out] = process.argv.slice(2);
const channel = process.argv.includes("--channel") ? process.argv[process.argv.indexOf("--channel") + 1] : "msedge";
if (!base || !out) {
  console.error("usage: node tools/perf.mjs <baseURL> <out.json> [--channel msedge|chrome]");
  process.exit(2);
}

const SLOW_4G = { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 };
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : undefined;
const own = process.argv.includes("--page") ? process.argv[process.argv.indexOf("--page") + 1] : "";
const PROFILES = [
  { profile: "phone-slow", context: { ...devices["Pixel 7"] }, cpu: 4, net: SLOW_4G, query: "" },
  { profile: "phone", context: { ...devices["Pixel 7"] }, cpu: 4, net: null, query: "" },
  { profile: "desktop-med", context: { viewport: { width: 1440, height: 900 } }, cpu: 1, net: null, query: "" },
  { profile: "desktop-high", context: { viewport: { width: 1440, height: 900 } }, cpu: 1, net: null, query: "&q=high" },
].filter((p) => !only || p.profile === only);

/** In the page from the start: the time of every animation frame in which the lap drew a new frame. */
const RECORD_FRAMES = () => {
  const times = [];
  let seen = -1;
  const tick = (now) => {
    const f = (window.__lap ?? window.__project)?.frames;
    if (typeof f === "number" && f !== seen) {
      if (seen >= 0) times.push(now);
      seen = f;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.__perfFrames = times;
};

async function measure(browser, p) {
  const ctx = await browser.newContext(p.context);
  await ctx.addInitScript(RECORD_FRAMES);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (p.net) await cdp.send("Network.emulateNetworkConditions", { offline: false, ...p.net });
  if (p.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });

  let bytes = 0;
  let counting = true;
  cdp.on("Network.loadingFinished", (e) => {
    if (counting) bytes += e.encodedDataLength;
  });

  try {
    await page.goto(`${base}/${own}?perf${p.query}`, { waitUntil: "commit" });
    await page.waitForFunction(() => document.documentElement?.dataset.lap === "running" || window.__project || location.pathname.endsWith("basic.html"), null, { timeout: 90_000 });
    if (page.url().includes("basic.html")) return { profile: p.profile, basic: true };

    // The scene comes in (its veil lifts), then the rest of the lap finishes loading behind it.
    await page.waitForFunction(() => performance.getEntriesByName("lap:scene-ready").length > 0 || window.__project?.scene === "ready", null, { timeout: 180_000 });
    const kbScene = Math.round(bytes / 1024);
    await page.waitForFunction(
      () => {
        const l = window.__lap;
        // A project's page has all it needs once its recording is ready to come forward.
        if (!l) return window.__project.reel().ready !== false;
        return l.props !== "loading" && l.surfaces !== "loading";
      },
      null,
      { timeout: 180_000 },
    );
    counting = false;

    const marks = await page.evaluate(() => {
      const at = (name) => {
        const e = performance.getEntriesByName(name)[0];
        return e ? Math.round(e.startTime) : null;
      };
      const fcp = performance.getEntriesByType("paint").find((e) => e.name === "first-contentful-paint");
      const gl = document.createElement("canvas").getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return {
        renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown",
        fcp: fcp ? Math.round(fcp.startTime) : null,
        firstFrame: at("lap:first-frame"),
        scene: at("lap:scene-ready"),
        loaded: Math.round(performance.now()),
      };
    });

    // 6 s of steady scrolling, driven in the page so the input rate doesn't depend on this script's timing.
    const intervals = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const start = performance.now();
          const from = window.__perfFrames.length;
          let last = start;
          const step = (now) => {
            scrollBy(0, (0.6 * innerHeight * (now - last)) / 1000);
            last = now;
            if (now - start < 6000) return requestAnimationFrame(step);
            const t = window.__perfFrames.slice(from);
            resolve(t.slice(1).map((x, i) => Math.round((x - t[i]) * 10) / 10));
          };
          requestAnimationFrame(step);
        }),
    );

    return { profile: p.profile, ...marks, kbScene, kb: Math.round(bytes / 1024), scroll: summarize(intervals) };
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch({ channel, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const results = [];
try {
  for (const p of PROFILES) {
    const r = await measure(browser, p);
    console.log(JSON.stringify(r));
    results.push(r);
  }
} finally {
  await browser.close();
}
writeFileSync(out, JSON.stringify({ base, channel, at: new Date().toISOString(), results }, null, 2) + "\n");
