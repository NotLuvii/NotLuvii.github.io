// The picture each project's page opens on, and its link preview: `node tools/stills.mjs [base]`, with the built site
// served (npm run preview). Taken from the page's own car, without its words, so the live one comes in over the same shot.
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const base = process.argv[2] ?? "http://localhost:4173";
const IDS = ["f1-simulator", "lap-delta", "vehicle-counter", "scam-detection", "resume-analyzer", "stock-predict"];
const SHOTS = [
  { name: "", width: 1600, height: 900 },
  { name: "-tall", width: 540, height: 1080 },
];
mkdirSync("public/projects", { recursive: true });
const browser = await chromium.launch({ channel: process.platform === "win32" ? "msedge" : undefined, args: ["--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])] });
for (const id of IDS)
  for (const { name, width, height } of SHOTS) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`${base}/${id}.html?force3d&still&clean&q=high`);
    await page.waitForFunction(() => window.__project?.scene === "ready", null, { timeout: 40_000 });
    await page.waitForTimeout(3500);
    const png = await page.screenshot();
    await sharp(png).webp({ quality: 72 }).toFile(`public/projects/${id}${name}.webp`);
    if (!name) await sharp(png).resize(1200, 630, { fit: "cover" }).jpeg({ quality: 82, mozjpeg: true }).toFile(`public/projects/${id}.jpg`);
    await page.close();
    console.log(id, width);
  }
await browser.close();
