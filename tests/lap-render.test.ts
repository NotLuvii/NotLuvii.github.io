import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { about, chapters, education, greeting, lap, more, roles, site, thread } from "../src/content";
import { SPANS } from "../src/lap/chapters";
import { renderLapBody, renderLapHead } from "../src/lap/render";
import { esc, setTotals } from "../src/render";

setTotals(JSON.parse(readFileSync("public/sequences/traffic/manifest.json", "utf8")).result.final);
const body = renderLapBody();
const text = body.replace(/<[^>]+>/g, "");

describe("the lap page as written at build time", () => {
  it("has one h1: the greeting, named in full", () => {
    expect(body.match(/<h1\b/g)).toHaveLength(1);
    expect(body).toContain(`aria-label="${esc(greeting.label)}"`);
  });

  it("has a section per stop, in lap order, each as tall as its span", () => {
    const found = [...body.matchAll(/<section class="stop[^"]*" id="([^"]+)" data-stop="(\d+)" style="--span:(\d+)"/g)];
    expect(found.map((m) => m[1])).toEqual(lap.stops.map((s) => s.id));
    found.forEach((m, i) => {
      expect(Number(m[2])).toBe(i);
      expect(Number(m[3])).toBe(SPANS[m[1] as keyof typeof SPANS]);
    });
  });

  it("carries every word of the content, as on the basic page", () => {
    const words = [
      site.name,
      site.lede,
      site.availability,
      site.email,
      ...chapters.flatMap((c) => [c.headline, c.lede, ...c.moments.flatMap((m) => [m.title, m.text]), c.limitation, c.recorded, ...(c.credit ? [c.credit] : [])]),
      thread.toResume,
      thread.toTraffic,
      ...more.flatMap((p) => [p.title, p.summary]),
      ...roles.flatMap((r) => [r.title, r.organization, ...r.points]),
      education.degree,
      education.school,
      about.interests,
      ...about.approach.map((a) => a.point),
      ...about.skills.flatMap((g) => g.items),
    ];
    for (const w of words) expect(text, w).toContain(esc(w));
  });

  it("states every figure in its text, with nothing waiting to count up", () => {
    for (const f of ["75%", "50%", "40%", "100 out of 100"]) expect(text).toContain(f);
    expect(body).not.toContain("data-to");
  });

  it("states the vehicle counter's totals from its run", () => {
    const totals = body.match(/<dl class="totals">([\s\S]*?)<\/dl>/)![1];
    expect(totals).toContain("<dt>Cars</dt><dd>32</dd>");
    expect(totals).toContain("<dt>Buses</dt><dd>3</dd>");
    expect(totals).toContain("<dt>Trucks</dt><dd>1</dd>");
  });

  it("labels each tool's known limitation as its track limits", () => {
    for (const c of chapters) expect(body).toContain(`<span class="limit-label">${esc(lap.limits)}</span> ${esc(c.limitation)}`);
  });

  it("starts with a way to the basic portfolio, and keeps one and the email on every screen", () => {
    // The first link on the page, inside the header so it sits in a landmark.
    expect(body.match(/<a [^>]*>[^<]*<\/a>/)![0]).toBe(`<a class="skip" href="basic.html">${esc(lap.skip)}</a>`);
    expect(body.indexOf('<a class="skip"')).toBeGreaterThan(body.indexOf('<header class="hud"'));
    expect(body.match(/href="basic\.html"/g)!.length).toBeGreaterThanOrEqual(2);
    expect(body).toContain(`href="mailto:${site.email}"`);
  });

  it("holds the HUD's parts where later code looks for them", () => {
    const hud = body.match(/<header class="hud"[\s\S]*?<\/header>/)![0];
    expect(hud).toContain('<a class="wordmark" href="#grid">');
    expect(hud).toMatch(/<p class="counter" data-counter>Grid · 1 \/ 7<\/p>/);
    expect(hud).toMatch(/<span class="speed" data-speed aria-hidden="true">/);
    expect(hud).toMatch(/<a class="[^"]*\bbasic-link\b[^"]*" href="basic\.html">/);
    expect(hud).toMatch(/<a class="[^"]*\bemail\b[^"]*" href="mailto:/);
  });

  it("links every stop from the track map, in order", () => {
    const nav = body.match(/<nav class="map"[\s\S]*?<\/nav>/)![0];
    expect([...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1])).toEqual(lap.stops.map((s) => s.id));
  });

  it("keeps the old addresses' targets", () => {
    for (const id of ["more", "experience", "about", "contact", "scam-detection", "resume-analyzer", "try"]) expect(body).toContain(`id="${id}"`);
  });

  it("has the canvas, hidden from screen readers, before the track", () => {
    expect(body.indexOf('<canvas id="gl" aria-hidden="true">')).toBeGreaterThan(-1);
    expect(body.indexOf('<canvas id="gl"')).toBeLessThan(body.indexOf('<main id="track">'));
  });

  it("describes the page for search and sharing", () => {
    const head = renderLapHead();
    expect(head).toContain("<title>Luvneet Bamrah: Software that shows its work</title>");
    expect(head).toContain(esc(site.description));
    expect(head).toContain('<meta name="theme-color" content="#050505">');
  });
});
