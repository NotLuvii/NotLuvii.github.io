import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { about, atWork, chapters, checkerCopy, education, greeting, lap, pit, pitRecorded, roles, site, details } from "../src/content";
import { BEATS, SPANS, type StopId } from "../src/lap/chapters";
import { startId } from "../src/lap/flags";
import { renderLapBody, renderLapHead, setAssetSizes, sideOf } from "../src/lap/render";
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
    const found = [...body.matchAll(/<section class="stop[^"]*" id="([^"]+)" data-stop="(\d+)" style="--span:([\d.]+)"/g)];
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
      ...pit.flatMap((p) => [p.title, p.summary, p.shows, p.limitation]),
      pitRecorded,
      ...atWork.flatMap((p) => [p.title, p.summary]),
      ...roles.flatMap((r) => [r.title, r.organization, ...r.points]),
      education.degree,
      education.school,
      about.interests,
      ...about.approach.map((a) => a.point),
      ...about.skills.flatMap((g) => g.items),
    ];
    for (const w of words) expect(text, w).toContain(esc(w));
  });

  it("a job's number, large, is one its own point states", () => {
    for (const { figure, points, headline } of roles) if (figure) {
      expect(points[headline]).toContain(figure.value);
      expect(body).toContain(`<strong>${figure.value}</strong> ${esc(figure.of)}`);
    }
    expect(roles.filter((r) => /\d+%/.test(r.points[r.headline])).every((r) => r.figure)).toBe(true);
  });

  it("states every figure in its text, with nothing waiting to count up", () => {
    for (const f of ["75%", "50%", "40%", "100 out of 100"]) expect(text).toContain(f);
    expect(body).not.toContain("data-to");
  });

  it("states the vehicle counter's totals from its run", () => {
    const totals = body.match(/<dl class="totals">([\s\S]*?)<\/dl>/)![1];
    const { car, bus, truck } = JSON.parse(readFileSync("public/sequences/traffic/manifest.json", "utf8")).result.final;
    expect(totals).toContain(`<dt>Cars</dt><dd>${car}</dd>`);
    expect(totals).toContain(`<dt>Buses</dt><dd>${bus}</dd>`);
    expect(totals).toContain(`<dt>Trucks</dt><dd>${truck}</dd>`);
  });

  /** A stop's section, and its panels' words. */
  const section = (id: string) => body.match(new RegExp(`<section class="stop[^"]*" id="${id}"[\\s\\S]*?</section>`))![0];
  const panels = (id: string) => section(id).split('<div class="words">').slice(1).map((p) => p.split("<dialog")[0]);
  const words = (html: string) => html.replace(/<[^>]+>/g, " ").split(/\s+/).filter((w) => /\p{L}|\d/u.test(w)).length;

  it("shows one short thing at a time: a stop's panels, none of them a wall of text", () => {
    for (const { id } of lap.stops) {
      expect(panels(id), id).toHaveLength(BEATS[id]);
      panels(id).forEach((p, i) => expect(words(p), `${id}, panel ${i + 1}`).toBeLessThanOrEqual(75));
    }
    const all = lap.stops.flatMap(({ id }) => panels(id).map(words)).sort((a, b) => a - b);
    expect(all[Math.floor(all.length / 2)]).toBeLessThanOrEqual(50);
  });

  it("stands each panel at the side its shot leaves free", () => {
    for (const { id } of lap.stops) {
      const sides = [...section(id).matchAll(/<div class="panel" data-side="([^"]+)">/g)].map((m) => m[1]);
      expect(sides, id).toEqual(sides.map((_, i) => sideOf(id as StopId, i)));
    }
  });

  it("the pit lane gives each project its name, then a panel with its words and links, and a place to link to", () => {
    pit.forEach((p, i) => {
      const [name, details] = panels("pit-lane").slice(2 * i, 2 * i + 2);
      for (const w of [p.title, p.kind, p.year, p.note].filter((w): w is string => !!w)) expect(name, `${p.title}: ${w}`).toContain(esc(w));
      for (const w of [p.title, p.short]) expect(details, `${p.title}: ${w}`).toContain(esc(w));
      for (const l of p.links ?? []) expect(details).toContain(`href="${esc(l.href)}"`);
    });
    expect(panels("pit-lane")).toHaveLength(2 * pit.length);
    for (const p of pit) expect(section("pit-lane")).toMatch(new RegExp(`<div class="stick" id="${p.id}"[^>]*>`));
  });

  it("the paddock tells each role by one point, and holds them all in the full history", () => {
    roles.forEach((r, i) => {
      expect(panels("paddock")[i]).toContain(esc(r.title));
      expect(panels("paddock")[i]).toContain(esc(r.points[r.headline]));
    });
    const history = body.match(/<dialog class="sheet wide" id="history"[\s\S]*?<\/dialog>/)![0];
    for (const r of roles) for (const p of r.points) expect(history).toContain(esc(p));
    expect(history).toContain(esc(education.degree));
    for (const p of atWork) expect(history).toContain(esc(p.title));
  });

  it("the skills are a list with a line each to the car, the lines hidden from screen readers", () => {
    const skills = panels("paddock").at(-1)!;
    expect([...skills.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1])).toEqual(lap.car.skills.map((s) => s.part));
    const svg = skills.match(/<svg class="leaders"[^>]*>([\s\S]*?)<\/svg>/)!;
    expect(svg[0]).toContain('aria-hidden="true"');
    expect(svg[1].match(/<path\/>/g)).toHaveLength(lap.car.skills.length);
  });

  it("every sheet has a button that opens it, a heading that takes the focus, and a way out", () => {
    const sheets = [...body.matchAll(/<dialog class="sheet[^"]*" id="([^"]+)" aria-labelledby="([^"]+)">([\s\S]*?)<\/dialog>/g)];
    expect(sheets.map((s) => s[1]).sort()).toEqual(["f1-simulator-details", "history", "interests", "lap-delta-details", "resume-analyzer-details", "scam-detection-details", "stock-predict-details", "try", "vehicle-counter-details"]);
    for (const [, id, label, html] of sheets) {
      expect(body, id).toMatch(new RegExp(`<button type="button" class="[^"]+" data-opens="${id}" aria-haspopup="dialog">`));
      expect(html, id).toContain(`<h2 id="${label}" class="title" tabindex="-1">`);
      expect(html, id).toContain(`data-close>${esc(lap.close)}</button>`);
    }
  });

  it("every project opens from its name, and from what it does", () => {
    for (const p of [...chapters, ...pit]) {
      const id = `${p.id}-details`;
      const mine = [...body.matchAll(/<div class="panel"[^>]* data-project="([^"]+)">[\s\S]*?(?=<div class="stick"|<dialog|<\/section>)/g)].filter((m) => m[1] === id).map((m) => m[0]);
      expect(mine.length, id).toBeGreaterThanOrEqual(2);
      for (const html of mine.slice(0, 2)) expect(html, id).toContain(`data-opens="${id}"`);
    }
    // Nothing else is one: a press on the paddock's picture opens nothing.
    expect(new Set([...body.matchAll(/data-project="([^"]+)"/g)].map((m) => m[1])).size).toBe(chapters.length + pit.length);
  });

  it("each project's sheet explains it in full, from content.ts", () => {
    for (const p of [...chapters, ...pit]) {
      const html = body.match(new RegExp(`<dialog class="sheet wide deep" id="${p.id}-details"[\\s\\S]*?</dialog>`))![0];
      const d = details[p.id];
      for (const w of [...d.about, ...d.steps.flatMap((s) => [s.title, s.text]), ...(d.checked ? [d.checked] : []), p.limitation, ...d.limits, d.built.join(", ")]) expect(html, p.id).toContain(esc(w));
      for (const l of p.links ?? []) expect(html, p.id).toContain(`href="${esc(l.href)}"`);
    }
  });

  it("each tool's sheet shows how it works: its moments with their pictures, sized", () => {
    for (const c of chapters) {
      const html = body.match(new RegExp(`<dialog class="sheet wide deep" id="${c.id}-details"[\\s\\S]*?</dialog>`))![0];
      c.moments.forEach((m) => expect(html).toContain(`alt="${esc(m.alt)}"`));
      expect(html.match(/<img [^>]*width="\d+" height="\d+"[^>]*loading="lazy"/g)).toHaveLength(c.moments.length);
    }
  });

  it("each pit project's sheet has its picture, what it shows, its limitation and how it was recorded", () => {
    pit.forEach((p, i) => {
      const html = body.match(new RegExp(`<dialog class="sheet wide deep" id="${p.id}-details"[\\s\\S]*?</dialog>`))![0];
      expect(html).toContain(`src="sequences/pit/still-${i + 1}.webp"`);
      for (const w of [p.alt, p.shows, p.limitation, pitRecorded]) expect(html).toContain(esc(w));
    });
  });

  it("the checker is a sheet in the pit lane, opened by a button in its panel", () => {
    const sector = section("pit-lane");
    expect(panels("pit-lane")[1]).toContain(`<button type="button" class="pill primary" data-opens="try" aria-haspopup="dialog">${esc(checkerCopy.title)}</button>`);
    const sheet = sector.match(/<dialog class="sheet try" id="try" aria-labelledby="try-title">([\s\S]*?)<\/dialog>/)!;
    expect(sheet).not.toBeNull();
    expect(sheet[1]).toContain(`<h2 id="try-title" class="title" tabindex="-1">${esc(checkerCopy.title)}</h2>`);
    expect(sheet[1]).toContain("data-checker");
    expect(sheet[1]).toContain(`data-close>${esc(lap.close)}</button>`);
    // One checker on the page, and only in its sheet.
    expect(body.match(/data-checker/g)).toHaveLength(1);
    expect(body.match(/id="try"/g)).toHaveLength(1);
  });

  it("gives each tool's known limitation a panel of its own, as its track limits", () => {
    for (const c of chapters) {
      expect(panels(c.id)[2]).toContain(`<h4 class="subtitle">${esc(lap.limits)}</h4>`);
      expect(panels(c.id)[2]).toContain(esc(c.shortLimit));
    }
  });

  it("says each thing in about fifteen words beside the car, and all of it in the sheet", () => {
    const count = (s: string) => s.split(/\s+/).length;
    chapters.forEach((c) => {
      expect(panels(c.id)[1]).toContain(`<p class="lede">${esc(c.short)}</p>`);
      const sheet = body.match(new RegExp(`<dialog class="sheet wide deep" id="${c.id}-details"[\\s\\S]*?</dialog>`))![0];
      for (const w of [c.lede, c.limitation]) expect(sheet).toContain(esc(w));
      for (const w of [c.short, c.shortLimit]) expect(count(w), w).toBeLessThanOrEqual(17);
    });
    pit.forEach((p, i) => {
      expect(panels("pit-lane")[2 * i + 1]).toContain(`<p class="lede">${esc(p.short)}</p>`);
      expect(body.match(new RegExp(`<dialog class="sheet wide deep" id="${p.id}-details"[\\s\\S]*?</dialog>`))![0]).toContain(esc(p.summary));
      expect(count(p.short), p.short).toBeLessThanOrEqual(17);
    });
    for (const w of [...Object.values(lap.car.why), ...Object.values(lap.car.whyPit)]) expect(count(w.text), w.text).toBeLessThanOrEqual(12);
    for (const id of ["f1-simulator", "lap-delta", "vehicle-counter", "pit-lane"]) panels(id).forEach((p, i) => expect(words(p), `${id}, panel ${i + 1}`).toBeLessThanOrEqual(48));
  });

  it("the paddock says how the work is done in a few words, with the degree, and all of it a button away", () => {
    const how = panels("paddock")[roles.length];
    for (const a of about.approach) expect(how).toContain(`<li>${esc(a.short)}</li>`);
    expect(how).toContain(esc(education.degree));
    expect(words(how)).toBeLessThanOrEqual(45);
    const more = body.match(/<dialog class="sheet" id="interests"[\s\S]*?<\/dialog>/)![0];
    for (const a of about.approach) for (const w of [a.point, a.from]) expect(more).toContain(esc(w));
  });

  it("says of every project which one it is, its name and what kind of thing, before anything else", () => {
    const first = [...chapters.map((c) => [panels(c.id)[0], c.name, c.kind, c.year]), ...pit.map((p, i) => [panels("pit-lane")[2 * i], p.title, p.kind, p.year])];
    first.forEach(([html, name, kind, year], i) => {
      const said = html!.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      expect(said).toContain(`${esc(lap.project)} ${i + 1} ${esc(lap.of)} ${first.length} ${esc(name!)} ${esc(kind!)}`);
      if (year) expect(said, name).toContain(year);
    });
    // And the name goes along with what is said next (glide.ts).
    pit.forEach((p, i) => { for (const b of [0, 1]) expect(panels("pit-lane")[2 * i + b]).toMatch(new RegExp(`data-name>${esc(p.title)}<`)); });
    for (const c of chapters) for (const b of [0, 1]) expect(panels(c.id)[b]).toMatch(new RegExp(`data-name>${esc(c.name)}<`));
  });

  it("keeps the projects and the experience apart: a heading each, and a name over their bars", () => {
    expect([...body.replace(/<dialog[\s\S]*?<\/dialog>/g, "").matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]).slice(0, 2)).toEqual(lap.acts.map((a) => a.label));
    const nav = body.match(/<nav class="map"[\s\S]*?<\/nav>/)![0];
    for (const a of lap.acts) expect(nav).toContain(`<li><span class="map-group" style="--stops:${a.stops}" aria-hidden="true">${esc(a.label)}</span><a href="#${a.at}"`);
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
    expect(hud).toMatch(/<a class="[^"]*\bbasic-link\b[^"]*" href="basic\.html">/);
    expect(hud).toMatch(/<a class="[^"]*\bemail\b[^"]*" href="mailto:/);
  });

  it("links every stop from the strip along the foot, in order, with the speed after them", () => {
    const nav = body.match(/<nav class="map"[\s\S]*?<\/nav>/)![0];
    expect([...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1])).toEqual(lap.stops.map((s) => s.id));
    expect(nav).toMatch(/<p class="speed" aria-hidden="true"><span class="speed-value" data-speed-value>0<\/span>/);
  });

  it("keeps the old addresses' targets", () => {
    for (const id of ["work", "more", "experience", "about", "contact", "scam-detection", "resume-analyzer", "try"]) expect(body, id).toContain(`id="${startId(`#${id}`)}"`);
  });

  it("has the canvas, hidden from screen readers, before the track", () => {
    expect(body.indexOf('<canvas id="gl" aria-hidden="true">')).toBeGreaterThan(-1);
    expect(body.indexOf('<canvas id="gl"')).toBeLessThan(body.indexOf('<main id="track">'));
  });

  it("describes the page for search and sharing", () => {
    const head = renderLapHead();
    expect(head).toContain("<title>Luvneet Bamrah: Software that shows its work</title>");
    expect(head).toContain(esc(site.description));
    expect(head).toContain('<meta name="theme-color" content="#000000">');
  });

  it("has the sound toggle in the header, off, before the basic portfolio", () => {
    expect(body).toMatch(/<button type="button" class="hud-link sound-toggle" data-sound aria-pressed="false"><span class="sound-label">Sound<\/span><\/button>[\s\S]*basic-link/);
    expect(lap.sound.toggle).toBe("Sound");
  });

  it("offers both sound choices in a card the script shows, inside the header's landmark", () => {
    expect(body).toMatch(/<header class="hud"[^]*data-entry[^]*<\/header>/);
    expect(body).toContain(`data-entry role="group" aria-label="${esc(lap.sound.group)}" hidden`);
    expect(body).toContain(`data-enter="on">${esc(lap.sound.on)}<`);
    expect(body).toContain(`data-enter="off">${esc(lap.sound.off)}<`);
    expect([lap.sound.on, lap.sound.off, lap.sound.group]).toEqual(["Enter with sound", "Enter without sound", "Sound for the lap"]);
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

  it("credits the car's maker where the car is seen, with the source, the licence and what changed", () => {
    const finish = body.slice(body.indexOf('id="contact"'));
    expect(finish).toContain(`href="${lap.car.source}"`);
    expect(finish).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
    for (const word of ["2004 Ferrari F2004", "Dave Love SketchFab", "CC BY 4.0", "repainted"]) expect(text).toContain(word);
  });
});
