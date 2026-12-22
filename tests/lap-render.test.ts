import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { about, chapters, checkerCopy, education, greeting, labels, lap, more, roles, site, thread } from "../src/content";
import { SPANS } from "../src/lap/chapters";
import { renderLapBody, renderLapHead, setAssetSizes, setPhotoList } from "../src/lap/render";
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

  it("the paddock holds Experience, then About, each in a panel of its own; the pit lane, the projects alone", () => {
    const section = (id: string) => body.match(new RegExp(`<section class="stop[^"]*" id="${id}"[\\s\\S]*?</section>`))![0];
    const panels = (id: string) => section(id).split('<div class="panel">').slice(1);
    const [work, person] = panels("paddock");
    expect(panels("paddock")).toHaveLength(2);
    expect(work).toContain('id="experience"');
    for (const r of roles) expect(work).toContain(esc(r.title));
    expect(work).toContain(esc(education.degree));
    expect(person).toContain('id="about"');
    expect(person).toContain(esc(labels.howIWork));
    for (const g of about.skills) expect(person).toContain(esc(g.group));
    expect(panels("pit-lane")).toHaveLength(1);
    for (const r of roles) expect(section("pit-lane")).not.toContain(esc(r.title));
  });

  it("gives each garage a pin: a pointer shortcut to its sheet, hidden from screen readers and the tab order", () => {
    const box = body.match(/<div class="pins" aria-hidden="true">([\s\S]*?)<\/div>/);
    expect(box).not.toBeNull();
    const pins = [...box![1].matchAll(/<button type="button" class="pin" tabindex="-1" data-pin="(\d+)" data-opens="([^"]+)">([^<]*)<\/button>/g)];
    expect(pins.map((p) => Number(p[1]))).toEqual(more.map((_, i) => i));
    const lists = [...body.matchAll(/<li data-garage="(\d+)">\s*<button type="button" class="garage" data-opens="([^"]+)"/g)];
    pins.forEach((p, i) => {
      expect(p[2]).toBe(lists[i][2]);
      expect(p[3]).toBe(esc(more[i].title));
    });
  });

  it("has a label for each word the thread carries, hidden from screen readers (the words are in the text)", () => {
    const box = body.match(/<div class="carry" aria-hidden="true">([\s\S]*?)<\/div>/);
    expect(box).not.toBeNull();
    const spans = [...box![1].matchAll(/<span class="carried" data-carried="(\d+)"><\/span>/g)];
    expect(spans.map((s) => Number(s[1]))).toEqual([...Array(Math.max(thread.phrases.length, thread.skills.length)).keys()]);
  });

  it("one button per project, each opening a sheet with its words", () => {
    const buttons = [...body.matchAll(/<li data-garage="(\d+)">\s*<button type="button" class="garage" data-opens="([^"]+)" aria-haspopup="dialog">([\s\S]*?)<\/button>/g)];
    expect(buttons.map((b) => Number(b[1]))).toEqual(more.map((_, i) => i));
    const ids = buttons.map((b) => b[2]);
    expect(new Set(ids).size).toBe(more.length);
    const sheets = new Map([...body.matchAll(/<dialog class="sheet" id="([^"]+)" aria-labelledby="([^"]+)">([\s\S]*?)<\/dialog>/g)].map((m) => [m[1], m]));
    let outside = body;
    more.forEach((p, i) => {
      expect(buttons[i][3]).toContain(esc(p.title));
      const sheet = sheets.get(ids[i]);
      expect(sheet, p.title).toBeDefined();
      const html = sheet![3];
      expect(html).toContain(`id="${sheet![2]}"`);
      expect(html).toMatch(new RegExp(`<h2 id="${sheet![2]}"[^>]*tabindex="-1"[^>]*>${esc(p.title).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</h2>`));
      for (const w of [p.summary, p.kind, p.year, p.note].filter((w): w is string => !!w)) expect(html, `${p.title}: ${w}`).toContain(esc(w));
      for (const l of p.links ?? []) expect(html).toContain(`href="${esc(l.href)}"`);
      expect(html).toContain(`data-close>${esc(lap.close)}</button>`);
      outside = outside.replace(sheet![0], "");
    });
    for (const p of more) expect(outside, p.title).not.toContain(esc(p.summary));
  });

  it("the checker is a sheet in Sector 1, opened by a button in its panel", () => {
    const sector = body.match(/<section class="stop[^"]*" id="scam-detection"[\s\S]*?<\/section>/)![0];
    const panel = sector.match(/<div class="panel">[\s\S]*?<\/div><\/div>/)![0];
    expect(panel).toContain(`<button type="button" class="pill" data-opens="try" aria-haspopup="dialog">${esc(checkerCopy.title)}</button>`);
    const sheet = sector.match(/<dialog class="sheet try" id="try" aria-labelledby="try-title">([\s\S]*?)<\/dialog>/)!;
    expect(sheet).not.toBeNull();
    expect(sheet[1]).toContain(`<h2 id="try-title" class="title" tabindex="-1">${esc(checkerCopy.title)}</h2>`);
    expect(sheet[1]).toContain("data-checker");
    expect(sheet[1]).toContain(`data-close>${esc(lap.close)}</button>`);
    // One checker on the page, and only in its sheet.
    expect(body.match(/data-checker/g)).toHaveLength(1);
    expect(body.match(/id="try"/g)).toHaveLength(1);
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

  it("has the sound toggle in the header, off, between the speed and the basic portfolio", () => {
    expect(body).toMatch(/data-speed[\s\S]*<button type="button" class="hud-link sound-toggle" data-sound aria-pressed="false"><span class="sound-label">Sound<\/span><\/button>[\s\S]*basic-link/);
    expect(lap.sound.toggle).toBe("Sound");
  });

  it("offers both sound choices in a card the script shows, inside the header's landmark", () => {
    expect(body).toMatch(/<header class="hud"[^]*data-entry[^]*<\/header>/);
    expect(body).toContain(`data-entry role="group" aria-label="${esc(lap.sound.group)}" hidden`);
    expect(body).toContain(`data-enter="on">${esc(lap.sound.on)}<`);
    expect(body).toContain(`data-enter="off">${esc(lap.sound.off)}<`);
    expect([lap.sound.on, lap.sound.off, lap.sound.group]).toEqual(["Start with sound", "Start muted", "Sound for the lap"]);
  });

  it("carries its assets' sizes for the loader, escaped so no file name can close the script", () => {
    setAssetSizes({ "models/a.glb": 5 });
    expect(renderLapBody()).toContain('<canvas id="gl" aria-hidden="true"></canvas>\n<script type="application/json" id="lap-sizes">{"models/a.glb":5}</script>');
    setAssetSizes({ "</script>": 1 });
    const out = renderLapBody();
    expect(out).toContain('{"\\u003c/script>":1}');
    expect(out).not.toContain('{"</script>');
    setAssetSizes({});
  });

  it("carries the list of its photos, so nothing waits on a request for it", () => {
    setPhotoList([{ id: "A", file: "A.ktx2", slot: 3 }]);
    expect(renderLapBody()).toContain('<script type="application/json" id="lap-photos">[{"id":"A","file":"A.ktx2","slot":3}]</script>');
    setPhotoList([{ id: "</script>", file: "x", slot: 0 }]);
    expect(renderLapBody()).not.toContain('{"id":"</script>');
    setPhotoList([]);
  });

  it("has the loader in the header, before the sound card, and the veil right over the canvas", () => {
    expect(lap.loading).toBe("Loading the lap");
    const loader = `<div class="loader" data-loader role="progressbar" aria-label="${esc(lap.loading)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="loader-bar"></span><span class="loader-value" aria-hidden="true">0%</span></div>`;
    const header = body.slice(body.indexOf('<header class="hud"'), body.indexOf("</header>"));
    expect(header).toContain(loader);
    expect(header.indexOf("data-loader")).toBeLessThan(header.indexOf("data-entry"));
    const veil = body.indexOf('<div class="veil" data-veil aria-hidden="true"></div>');
    expect(veil).toBeGreaterThan(body.indexOf('id="gl"'));
    expect(veil).toBeLessThan(body.indexOf('<main id="track">'));
  });

  it("has the slow-device notice in the header, hidden inside a status that's always there to announce it", () => {
    expect(lap.slow).toEqual({ note: "The 3D lap is running slowly on this device.", basic: "Open the basic portfolio", stay: "Stay on the lap" });
    const header = body.slice(body.indexOf('<header class="hud"'), body.indexOf("</header>"));
    expect(header).toContain(
      `<div role="status"><div class="slow" data-slow hidden><p>${esc(lap.slow.note)}</p><a href="basic.html">${esc(lap.slow.basic)}</a><button type="button" data-stay>${esc(lap.slow.stay)}</button></div></div>`,
    );
  });
});
