/**
 * `npm run brand`: the site's icon files and its share image, all from the site itself.
 *
 * public/favicon.svg (drawn by hand: the racing line) becomes favicon.ico (16 and 32 px) and
 * apple-touch-icon.png (180 px, square: iOS rounds it). public/og.jpg, what a link to the site shows, is a
 * frame of the lap with the words from src/content.ts over it, taken in Edge from the built site:
 *
 *   npm run build && npx vite preview --port 4176 --strictPort     (in another terminal)
 *   npm run brand -- http://localhost:4176
 *
 * Without an address, only the icons are made.
 */
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const svg = readFileSync("public/favicon.svg", "utf8");
const png = (size, source = svg) => sharp(Buffer.from(source), { density: (72 * size) / 64 }).resize(size, size).png().toBuffer();

/** An .ico holding PNGs: a 6-byte header, a 16-byte entry for each, then the images. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head[e] = head[e + 1] = size;
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(at, e + 12);
    at += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

writeFileSync("public/favicon.ico", ico(await Promise.all([16, 32].map(async (size) => ({ size, data: await png(size) })))));
writeFileSync("public/apple-touch-icon.png", await sharp(await png(180, svg.replace(' rx="14"', ""))).flatten({ background: "#050505" }).png().toBuffer());
console.log("icons: public/favicon.ico, public/apple-touch-icon.png");

const base = process.argv[2];
if (base) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ channel: "msedge", args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 630 }, deviceScaleFactor: 1 });
    await page.goto(`${base}/?force3d&q=high&still&clean`);
    await page.waitForFunction(() => document.querySelector("[data-veil]")?.hidden && window.__lap.surfaces !== "loading" && window.__lap.photos >= 0, null, { timeout: 60_000 });
    // On the straight, the start lights lit ahead. The picture is the left 1200 of 1600 px, so what the
    // camera looks at sits right of centre, clear of the words.
    await page.evaluate(() => scrollTo({ top: innerHeight * 0.9, behavior: "instant" }));
    await page.waitForTimeout(3500);
    const text = await page.evaluate(() => document.querySelector('meta[property="og:title"]').content.split(": "));
    await page.evaluate(([name, title]) => {
      const box = document.createElement("div");
      const line = (words, css) => {
        const p = document.createElement("p");
        p.textContent = words;
        p.style.cssText = `margin:0;${css}`;
        box.append(p);
      };
      line(name, "font-size:34px;font-weight:600;color:#d4ff3a");
      line(title, "margin-top:14px;font-size:68px;font-weight:700;line-height:1.02;letter-spacing:-.03em;color:#efece4;max-width:480px");
      box.style.cssText = "position:fixed;inset:0;z-index:99;display:flex;flex-direction:column;justify-content:center;padding:0 64px;font-family:inherit;background:linear-gradient(90deg,rgba(5,5,5,.8) 0,rgba(5,5,5,.55) 280px,rgba(5,5,5,0) 520px)";
      document.getElementById("track").style.visibility = "hidden";
      document.body.append(box);
    }, text);
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 1200, height: 630 } });
    writeFileSync("public/og.jpg", await sharp(shot).jpeg({ quality: 86, mozjpeg: true }).toBuffer());
    console.log("share image: public/og.jpg");
  } finally {
    await browser.close();
  }
}
