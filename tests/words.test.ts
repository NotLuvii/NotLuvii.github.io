import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as content from "../src/content";
import { PROJECTS } from "../src/lap/project/beats";
import { renderProjectBody, renderProjectHead } from "../src/lap/project/render";
import { renderLapBody, renderLapHead } from "../src/lap/render";
import { renderBody, renderHead, setTotals } from "../src/render";

/* Spec 6.7: every word either page shows or announces comes from src/content.ts. Each text node and each
   announced attribute is taken in turn; every string in content.ts is struck from it (longest first, as
   whole words, in any case); what's left may hold digits, punctuation and symbols, but no letters. */

setTotals(JSON.parse(readFileSync("public/sequences/traffic/manifest.json", "utf8")).result.final);

/** Every string in content.ts, however deep. */
const strings = (v: unknown): string[] =>
  typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : [];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A sentence may be used without its full stop (a page title, say).
const STRIKES = [...new Set(strings(content).flatMap((s) => [s.trim(), s.trim().replace(/[.!?]$/, "")]).filter(Boolean))]
  .sort((a, b) => b.length - a.length)
  .map((s) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(s)}(?![\\p{L}\\p{N}])`, "giu"));

const decode = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " })[e]!);

/** What a page says: its runs of text, and the values of the attributes read aloud or shown. A <span>
    marks a run (as \0) without ending it: a figure inside a sentence belongs to it, while a counter's
    number and label beside each other are separate words. Every other tag ends a run. */
function said(html: string): string[] {
  const bare = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/?span\b[^>]*>/g, "\0");
  const attrs = [...bare.matchAll(/\s(?:aria-label|alt|placeholder|title|data-placeholder)="([^"]*)"/g)].map((m) => m[1]);
  const text = bare.split(/<[^>]*>/);
  return [...text, ...attrs].map((s) => decode(s).replace(/\s+/g, " ").trim()).filter((s) => s.replace(/\0/g, ""));
}

/** The words left once every content string is struck out. */
const leftover = (s: string) => STRIKES.reduce((rest, re) => rest.replace(re, " "), s);
const clean = (s: string) => !/\p{L}/u.test(leftover(s));
/** A run passes read whole (its spans joined) or span by span. */
const notFromContent = (html: string) =>
  said(html)
    .filter((run) => !clean(run.replace(/\0/g, "")) && !run.split("\0").every(clean))
    .map((run) => run.replace(/\0/g, ""));

describe("every word comes from content.ts", () => {
  it.each<[string, () => string]>([
    ["the lap", () => renderLapHead() + renderLapBody()],
    ["the basic page", () => renderHead() + renderBody()],
    ...PROJECTS.map((p) => [`${p.id}’s page`, () => renderProjectHead(p.id) + renderProjectBody(p.id)] as [string, () => string]),
  ])("%s", (_, page) => {
    expect(notFromContent(page())).toEqual([]);
  });

  it("the check itself catches a word that isn't there", () => {
    expect(notFromContent(`<p>${content.site.name}</p><p>Words typed in here</p><button aria-label="Shut">×</button>`)).toEqual(["Words typed in here", "Shut"]);
  });
});
