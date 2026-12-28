/// <reference types="vitest/config" />
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { assetSizes } from "./src/build/asset-sizes";
import { chapters } from "./src/content";
import { GATE, NOSCRIPT, PAGE_GATE } from "./src/lap/gate";
import { PROJECTS } from "./src/lap/project/beats";
import { projectAttributes, renderProjectBody, renderProjectHead } from "./src/lap/project/render";
import { renderLapBody, renderLapHead, setAssetSizes } from "./src/lap/render";
import { renderBody, renderHead, setStillSizes, setTotals, type StillSizes, type Totals } from "./src/render";

/** Still sizes from each sequence's manifest, so the stills reserve their space. */
function stillSizes(): StillSizes {
  const out: StillSizes = {};
  for (const name of [...chapters.map((c) => c.sequence), "pit"]) {
    const file = `public/sequences/${name}/manifest.json`;
    if (existsSync(file)) out[name] = JSON.parse(readFileSync(file, "utf8")).desktop.stills ?? [];
  }
  return out;
}

/** The vehicle counter's final totals, from its manifest, so the page states them in its text. */
function totals(): Totals | null {
  const file = "public/sequences/traffic/manifest.json";
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).result.final : null;
}

/** Every page is written from src/content.ts at build time, so all of it reads without JavaScript:
    basic.html is today's page (the basic portfolio), index.html the 3D lap, and each project has one of its own. */
function story(): Plugin {
  return {
    name: "story-html",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => {
        setStillSizes(stillSizes());
        setTotals(totals());
        setAssetSizes(assetSizes());
        return html
          .replace("<!--basic-head-->", () => renderHead())
          .replace("<!--basic-body-->", () => renderBody())
          .replace("<!--lap-head-->", () => `<script>${GATE}</script>${NOSCRIPT}${renderLapHead()}`)
          .replace("<!--lap-body-->", () => renderLapBody())
          .replace(/<html lang="en">(?=[\s\S]*<!--project-head:([\w-]+)-->)/, (_, id: string) => `<html lang="en" ${projectAttributes(id)}>`)
          .replace(/<!--project-head:([\w-]+)-->/, (_, id: string) => `<script>${PAGE_GATE}</script>${renderProjectHead(id)}`)
          .replace(/<!--project-body:([\w-]+)-->/, (_, id: string) => renderProjectBody(id));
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
      input: Object.fromEntries([["main", "index"], ["basic", "basic"], ...PROJECTS.map((p) => [p.id, p.id])].map(([name, file]) => [name, fileURLToPath(new URL(`${file}.html`, import.meta.url))])),
    },
  },
  server: { port: 5173 },
  // The unit tests; the browser tests in e2e/ run under Playwright.
  test: { include: ["tests/**/*.test.ts"] },
});
