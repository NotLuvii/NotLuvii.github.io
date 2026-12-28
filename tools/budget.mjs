/**
 * The lap's initial-JavaScript budget (spec §9): every script the page fetches before its first frame,
 * gzipped as a static host serves it, must total under 300 KB (307,200 bytes), and none of it may be
 * GSAP (that stays on the basic page), the glTF loader, the KTX2 loader, the depth of field, the streaks or
 * the checker (the models, the surfaces and those passes load after the first frame; the checker when its
 * sheet first opens). Run
 * after `npm run build`:
 *
 *   node tools/budget.mjs [page.html ...]
 *
 * With no page named it takes the lap and every project's own page (`dist/<project>.html`), each on its own.
 *
 * Prints each script with its gzip size and the total; exits 1 over budget or if either slipped in.
 */
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

export const BUDGET = 307_200;

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1];

/** The scripts a page fetches up front, in document order: module entry scripts, module preloads and
    classic external scripts. Inline scripts are part of the HTML, so they aren't counted here. */
export function initialScripts(html) {
  const found = [];
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    if (/^<link/i.test(tag)) {
      if (/\srel\s*=\s*["']modulepreload["']/i.test(tag)) found.push(attr(tag, "href"));
    } else {
      const src = attr(tag, "src");
      if (src) found.push(src);
    }
  }
  return found.filter(Boolean);
}

/** What an initial script mustn't carry. glTF extension names survive minification, so they mark the
    glTF loader wherever it ends up. */
export function problems(buf) {
  const found = [];
  if (buf.includes("gsap")) found.push("GSAP is in the lap's initial scripts; it belongs to the basic page only.");
  if (buf.includes("KHR_materials_")) found.push("The glTF loader is in the lap's initial scripts; the models load after the first frame.");
  if (buf.includes("basis_transcoder")) found.push("The KTX2 loader is in the lap's initial scripts; the surfaces load after the first frame.");
  if (buf.includes("#define PASS_DOF")) found.push("The depth of field is in the lap's initial scripts; it loads after the first frame.");
  if (buf.includes("#define PASS_STREAKS")) found.push("The streaks are in the lap's initial scripts; they load after the first frame.");
  if (buf.includes("try-issues")) found.push("The checker is in the lap's initial scripts; it loads when its sheet first opens.");
  if (buf.includes("recording:")) found.push("The screens are in the lap's initial scripts; they load after the surfaces.");
  return found;
}

/** Size in bytes once gzipped at level 9. */
export const gzipSize = (buf) => gzipSync(buf, { level: 9 }).length;

function main(htmlPath) {
  const root = dirname(htmlPath);
  const rows = initialScripts(readFileSync(htmlPath, "utf8")).map((src) => {
    const buf = readFileSync(resolve(root, src.replace(/^\.?\//, "")));
    return { src, raw: buf.length, gzip: gzipSize(buf), problems: problems(buf) };
  });
  const total = rows.reduce((a, r) => a + r.gzip, 0);
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  for (const r of rows) console.log(`${kb(r.gzip).padStart(9)} gzip  ${kb(r.raw).padStart(9)} raw  ${r.src}${r.problems.length ? "  ← see below" : ""}`);
  console.log(`${kb(total).padStart(9)} total, budget ${kb(BUDGET)} (${Math.round((total / BUDGET) * 100)}%)`);
  let ok = true;
  if (total > BUDGET) {
    console.error(`Over budget by ${kb(total - BUDGET)}: move something behind a lazy import (spec §9).`);
    ok = false;
  }
  for (const r of rows)
    for (const p of r.problems) {
      console.error(`${r.src}: ${p}`);
      ok = false;
    }
  if (!ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const named = process.argv.slice(2).map((p) => resolve(p));
  const dist = (page) => fileURLToPath(new URL(`../dist/${page}.html`, import.meta.url));
  const own = ["f1-simulator", "lap-delta", "vehicle-counter", "scam-detection", "resume-analyzer", "stock-predict"].map(dist).filter(existsSync);
  for (const page of named.length ? named : [dist("index"), ...own]) {
    console.log(basename(page));
    main(page);
  }
}
