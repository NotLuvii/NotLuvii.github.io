/// <reference types="vitest/config" />
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { assetSizes } from "./src/build/asset-sizes";
import { chapters } from "./src/content";
import { GATE, NOSCRIPT } from "./src/lap/gate";
import { renderLapBody, renderLapHead, setAssetSizes, setPhotoList } from "./src/lap/render";
import { renderBody, renderHead, setStillSizes, setTotals, type StillSizes, type Totals } from "./src/render";

/** Still sizes from each sequence's manifest, so the stills reserve their space. */
function stillSizes(): StillSizes {
  const out: StillSizes = {};
  for (const c of chapters) {
    const file = `public/sequences/${c.sequence}/manifest.json`;
    if (existsSync(file)) out[c.sequence] = JSON.parse(readFileSync(file, "utf8")).desktop.stills ?? [];
  }
  return out;
}

/** The vehicle counter's final totals, from its manifest, so the page states them in its text. */
function totals(): Totals | null {
  const file = "public/sequences/traffic/manifest.json";
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).result.final : null;
}

/** Both pages are written from src/content.ts at build time, so all of it reads without JavaScript:
    basic.html is today's page (the basic portfolio), index.html the 3D lap. */
function story(): Plugin {
  return {
    name: "story-html",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => {
        setStillSizes(stillSizes());
        setTotals(totals());
        setAssetSizes(assetSizes());
        setPhotoList(JSON.parse(readFileSync("public/photos/photos.json", "utf8")));
        return html
          .replace("<!--basic-head-->", () => renderHead())
          .replace("<!--basic-body-->", () => renderBody())
          .replace("<!--lap-head-->", () => `<script>${GATE}</script>${NOSCRIPT}${renderLapHead()}`)
          .replace("<!--lap-body-->", () => renderLapBody());
      },
    },
  };
}

export default defineConfig({
  base: "./",
  // Like GitHub Pages: an address with no page is a 404, never a fallback to index.html.
  appType: "mpa",
  plugins: [story()],
  build: {
    target: "es2022",
    assetsInlineLimit: 0,
    rollupOptions: {
      input: { main: fileURLToPath(new URL("index.html", import.meta.url)), basic: fileURLToPath(new URL("basic.html", import.meta.url)) },
    },
  },
  server: { port: 5173 },
  // The unit tests; the browser tests in e2e/ run under Playwright.
  test: { include: ["tests/**/*.test.ts"] },
});
