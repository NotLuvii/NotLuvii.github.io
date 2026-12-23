/* Records the projects in use, frame by frame, for the screens the scroll plays: each app's own page, driven
   as a visitor would, with nothing on screen drawn here.
     node tools/record-apps.mjs f1    <the F1 project's docs folder>
     node tools/record-apps.mjs delta <Lap Delta's dist folder>
     node tools/record-apps.mjs pit   <a resume, as a PDF>
     node tools/record-apps.mjs traffic <the vehicle counter's report folder>
   Add `phone` to f1, delta or traffic, after the first, for the same again at a phone's size (the basic page's phone frame).
   `pit` is one recording of three apps, which must be running: the scam detector on 3035 (`npm start`), the
   resume analyzer on 5000 (`python app.py`) and StockPredict on 4303 (`PORT=4303 python StockPredict/app.py`).
   Writes public/sequences/<name>: the frames, a still per moment, and a manifest with what the app showed, so
   that the tests can hold the page's words to it. */
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { mkdirSync, readFile, readFileSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const [, , name, source, size = "desktop"] = process.argv;
const PHONE = size === "phone";
if (!["f1", "delta", "traffic", "pit"].includes(name) || !source || (PHONE && name === "pit")) throw new Error("usage: record-apps.mjs <f1|delta|traffic|pit> <folder or file> [phone]");
const OUT = `public/sequences/${name}`;
/** The page as the app lays it out, and a frame as it is kept. */
const PAGE = PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 };
// Video fills most of the counter's page, so its frames are kept smaller.
const FRAME = PHONE ? [585, 1266] : name === "traffic" ? [1280, 800] : [1440, 900];
const SCALE = name === "traffic" && !PHONE ? 1 : 2;
const QUALITY = { f1: 60, delta: 62, traffic: 44, pit: 62 }[name];

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const serve = (root, port) =>
  createServer((q, r) => {
    const file = join(root, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
    readFile(file, (e, data) => {
      r.writeHead(e ? 404 : 200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      r.end(data);
    });
  }).listen(port);

const server = name === "pit" || name === "traffic" ? undefined : serve(source, 4190);
const browser = await chromium.launch({ channel: "msedge", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: PAGE, deviceScaleFactor: SCALE, colorScheme: "dark" });
rmSync(PHONE ? `${OUT}/phone` : OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/${size}`, { recursive: true });

let n = 0;
let last;
const moments = [];
const stills = [];
const shot = async () => {
  last = await page.screenshot();
  await sharp(last).resize(...FRAME).webp({ quality: QUALITY, effort: 6 }).toFile(`${OUT}/${size}/${String(++n).padStart(3, "0")}.webp`);
};
const frames = async (k, step = () => page.waitForTimeout(45)) => {
  for (let i = 0; i < k; i++) {
    await step(i);
    await shot();
  }
};
/** Ends a moment: a still of its last frame, whole or the part `sel` covers. */
const moment = async (sel) => {
  moments.push([moments.at(-1)?.[1] ?? 0, n]);
  // The stills are the first recording's.
  if (PHONE) return;
  let img = sharp(last);
  if (sel) {
    const b = await page.locator(sel).first().boundingBox();
    const [x, y] = [Math.max(0, b.x - 14), Math.max(0, b.y - 14)];
    img = img.extract({ left: Math.round(x * SCALE), top: Math.round(y * SCALE), width: Math.round(Math.min(PAGE.width - x, b.width + 28) * SCALE), height: Math.round(Math.min(PAGE.height - y, b.height + 28) * SCALE) });
  }
  const { width, height } = await sharp(await img.png().toBuffer()).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 80, effort: 6 }).toFile(`${OUT}/still-${moments.length}.webp`);
  stills.push([width, height]);
};
/** Fills a field in steps, as it would look typed. */
const type = async (sel, text, k) => {
  for (let i = 1; i <= k; i++) {
    await page.fill(sel, text.slice(0, Math.round((text.length * i) / k)));
    await shot();
  }
};
const top = (sel, gap = 0) => page.evaluate(([s, g]) => window.scrollTo(0, document.querySelector(s).getBoundingClientRect().top + scrollY - g), [sel, gap]);
const text = (sel) => page.locator(sel).first().innerText();

async function f1() {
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
  // 1: the grid, the lights, and how a thousand races went.
  await top("#track", 60);
  await frames(5);
  await page.click("#go");
  await frames(9, () => page.waitForTimeout(120));
  await page.waitForFunction(() => window.__view?.endT, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__view.pause());
  await top("#outcomes", 110);
  await frames(10);
  const result = { title: await text("#results-title"), outcomes: (await text("#tower")).split("\n").filter(Boolean) };
  await moment();
  // 2: one of them on the map, lights to flag. A lap and a little at a time after the first, so the cars go round.
  await top("#replay", 16);
  const race = await page.evaluate(() => ({ end: window.__view.endT, lap: window.__view.cars[0].lapT }));
  const seek = (T) => page.evaluate((t) => window.__view.seekTime(t), T).then(() => page.waitForTimeout(16));
  const first = 10;
  await frames(first, (i) => seek(1 + i * 2.4));
  const rest = 30;
  const from = 1 + (first - 1) * 2.4;
  const laps = Math.floor((race.end - from) / race.lap / rest);
  const step = (race.end - from) / rest;
  await frames(rest, (i) => seek(i === rest - 1 ? race.end : from + (i + 1) * step));
  result.race = { laps: await page.evaluate(() => window.__view.cars[0].lapEnd.length), step: laps };
  result.finish = await text("#sample-result");
  await moment();
  // 3: the same race from behind one of the cars.
  for (const label of ["Onboard", "Chase"]) await page.evaluate((l) => [...document.querySelectorAll("#replay button")].find((b) => b.textContent.trim() === l).click(), label);
  await page.waitForTimeout(2500);
  // The camera eases after the car, so it gets a run-up.
  for (let i = -20; i < 0; i++) await seek(43 + i * 0.22);
  await top("#replay", 16);
  await frames(32, (i) => seek(43 + i * 0.22));
  await moment();
  return result;
}

async function delta() {
  await page.goto("http://localhost:4190/");
  await page.waitForSelector(".answer h2");
  await page.waitForTimeout(600);
  const [who, other] = [page.locator(".driver.a select"), page.locator(".driver.b select")];
  // 1: another circuit, and two drivers to compare: Austin, where six thousandths of a second split them.
  await frames(5);
  await page.locator(".where select").selectOption("11392");
  await page.waitForTimeout(500);
  await frames(5);
  await who.selectOption("HAM");
  await frames(5);
  await other.selectOption("RUS");
  await frames(7);
  const result = { circuit: await page.locator(".where option:checked").innerText(), drivers: [await who.locator("option:checked").innerText(), await other.locator("option:checked").innerText()], answer: await text(".answer h2"), why: await text(".answer p") };
  await moment();
  // 2: both laps run, and the gap opens and closes.
  await page.click(".play");
  await frames(34, () => page.waitForTimeout(330));
  await page.evaluate(() => [...document.querySelectorAll(".play")].find((b) => b.textContent === "Pause")?.click());
  await moment();
  // 3: the corners that made it, and why.
  const rows = await page.locator(".sections li button").all();
  const gains = await Promise.all(rows.map(async (r) => ({ r, at: rows.indexOf(r), close: (await r.innerText()).includes("Too close"), gain: parseFloat((await r.locator(".gain").innerText()).replace("±", "")) })));
  // Every part of the lap, for the timing tower: who gains there, and how much.
  const codes = await page.locator(".sections .ends span").allInnerTexts();
  result.rows = await Promise.all(rows.map(async (row) => ({ name: await row.locator(".name").innerText(), gain: await row.locator(".gain").innerText(), who: (await row.locator(".bar.even").count()) ? null : (await row.locator(".bar.b").count()) ? codes[1].split(" ")[0] : codes[0].split(" ")[0] })));
  result.colours = await page.evaluate(() => { const s = getComputedStyle(document.querySelector(".page")); return [s.getPropertyValue("--a").trim(), s.getPropertyValue("--b").trim()]; });
  const best = gains.filter((g) => !g.close).sort((a, b) => a.gain - b.gain).slice(-3).sort((a, b) => a.at - b.at);
  result.sections = [];
  for (const g of best) {
    await g.r.click();
    await page.mouse.move(2, 2);
    await frames(8);
    result.sections.push((await g.r.innerText()).split("\n").filter(Boolean));
  }
  await moment();
  return result;
}

/** What the vehicle counter's own totals say at each frame. */
const counts = [];
const SOURCE = { title: "Intersection Pie-IX-Sherbrooke", author: "Thomas1313", licence: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Intersection_Pie-IX-Sherbrooke.webm" };

async function traffic() {
  await page.goto(pathToFileURL(join(source, "index.html")).href);
  await page.waitForFunction(() => document.getElementById("video").readyState >= 2);
  const length = await page.evaluate(() => R.length);
  /** The report at a frame of the clip, moved there as its own slider moves it. */
  const at = async (f) => {
    await page.evaluate(async (f) => {
      const there = Math.abs(video.currentTime * R.fps - f) < 0.5 ? null : new Promise((r) => video.addEventListener("seeked", r, { once: true }));
      const s = document.getElementById("seek");
      s.value = f;
      s.dispatchEvent(new Event("input"));
      await there;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, f);
    counts.push(await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".sign [data-cls]")].map((e) => [e.dataset.cls, +e.querySelector("dd").textContent]))));
  };
  const run = (k, from, to) => frames(k, (i) => at(Math.round(from + ((to - from) * i) / (k - 1))));
  // The one to follow: the car that comes closest as it crosses, not one waiting at the lights.
  const picked = await page.evaluate(() => {
    const size = (v) => Math.max(...v.boxes.map((b) => (b ? b[2] * b[3] : 0)));
    const v = R.vehicles.filter((v) => !v.check && v.cls === "car" && v.to - v.from < 10 * R.fps).sort((a, b) => size(b) - size(a))[0];
    return { id: v.id, name: name(v), from: v.from, to: v.to };
  });
  const crossing = Math.round(picked.from + (picked.to - picked.from) * 0.4);
  // 1: the junction as the clip starts, and everything found in it; then wound on to that car.
  await run(28, 0, 175);
  await run(10, 270, crossing);
  await moment();
  // 2: it's picked in the log, and followed until it's gone.
  await page.evaluate((id) => byId.get(id).button.click(), picked.id);
  await page.mouse.move(2, 2);
  await run(28, crossing + 4, picked.to);
  await moment();
  // 3: the rest of the clip, the totals growing, and what the log would have you check.
  await page.evaluate((id) => byId.get(id).button.click(), picked.id);
  await run(30, picked.to + 8, length - 1);
  await page.click("#only");
  await page.mouse.move(2, 2);
  await frames(6, () => at(length - 1));
  await moment();
  return { final: counts.at(-1), check: await text("#only"), picked, seconds: Math.round(length / (await page.evaluate(() => R.fps))), model: await page.evaluate(() => R.model), tracker: "DeepSORT max_age=30", counting: "each confirmed track ID once" };
}

const POSTING =
  "Software Developer\n\nWe're building quality and production tools for a manufacturing team.\n\nYou'll write Python and SQL every day: reports in Power BI, data checks in Python, and REST APIs our React front end uses. SQL comes first.\n\nNice to have: AWS, Docker and Kubernetes. We value communication and problem solving.";

async function pit() {
  const result = {};
  // 1: a scam email, checked.
  await page.goto("http://localhost:3035/", { waitUntil: "networkidle" });
  await page.click("[data-sample=email]");
  const email = await page.inputValue("#input-email");
  await page.reload({ waitUntil: "networkidle" });
  await frames(2);
  await type("#input-email", email, 9);
  await page.click("[data-detect=email]");
  // The frame the verdict arrives on: the lap sounds it there.
  const at = n;
  await frames(12);
  result.scam = { score: await text("#risk-value"), level: await text("#risk-level"), issues: await page.locator("#issues-list li").allInnerTexts(), sum: await text("#sum"), at };
  await moment();
  // 2: a resume against a posting.
  await page.goto("http://localhost:5000/", { waitUntil: "networkidle" });
  await frames(2);
  await type("#job-description", POSTING, 8);
  await page.setInputFiles("#resume", source);
  await frames(2);
  await page.click("#analyze-btn");
  await page.waitForSelector("#analysis-container:not([hidden])");
  await frames(14);
  result.resume = { score: await text("#relevance-score"), skills: await page.locator("#skills li").allInnerTexts() };
  await moment();
  // 3: a stock looked up, its record, and a holding.
  await page.goto("http://localhost:4303/", { waitUntil: "networkidle" });
  await frames(2);
  await type("#ticker", "AAPL", 4);
  await page.keyboard.press("Enter");
  await page.waitForSelector("#stock:not([hidden])", { timeout: 60000 });
  await page.waitForSelector(".stock[aria-busy=false]");
  await frames(5);
  for (const d of [126, 252]) {
    await page.click(`[data-days="${d}"]`);
    await frames(4);
  }
  await page.fill("#quantity", "5");
  await frames(1);
  await page.click("#add button");
  await page.waitForSelector("#sums:not([hidden])", { timeout: 60000 });
  await frames(6);
  result.stock = { name: await text("#name"), guess: await text("#guess"), verdict: await text("#verdict"), reason: await text("#reason") };
  await moment();
  return result;
}

const result = await { f1, delta, traffic, pit }[name]();
const form = { width: FRAME[0], height: FRAME[1], frames: n, moments, ...(counts.length ? { counts } : {}), ...(PHONE ? {} : { stills }) };
const was = PHONE ? JSON.parse(readFileSync(`${OUT}/manifest.json`, "utf8")) : undefined;
const said = (r) => r.outcomes ?? r.answer ?? r.final;
// The words on the page are held to the first recording's result: this one must say the same.
if (was && JSON.stringify(said(was.result)) !== JSON.stringify(said(result))) throw new Error("the app said something else this time");
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(was ? { ...was, phone: form } : { app: name, recordedAt: new Date().toISOString(), ...(name === "traffic" ? { source: SOURCE } : {}), desktop: form, result }, null, 1) + "\n");
await browser.close();
server?.close();
console.log(`${n} frames`, JSON.stringify(result, null, 1));
