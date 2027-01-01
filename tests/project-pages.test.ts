import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { chapters, checkerCopy, details, found, lap, pit, pitRecorded, site } from "../src/content";
import { beatsOf, cutAt as CUT, PROJECTS, viewOf, worldOf } from "../src/lap/project/beats";
import { renderProjectBody, renderProjectHead } from "../src/lap/project/render";
import { esc, renderBody, setStillSizes, setTotals } from "../src/render";
import { renderLapBody } from "../src/lap/render";

const manifest = (name: string) => JSON.parse(readFileSync(`public/sequences/${name}/manifest.json`, "utf8")).result;
beforeAll(() => {
  setTotals(manifest("traffic").final);
  setStillSizes({ f1: [[1200, 750]], delta: [[1200, 750]], traffic: [[1200, 750]], pit: [[1200, 750]] });
});
const all = [...chapters.map((c) => ({ ...c, title: c.name, words: [c.headline, c.lede, c.recorded, ...c.moments.flatMap((m) => [m.title, m.text, m.alt])] })), ...pit.map((p) => ({ ...p, words: [p.summary, p.shows, p.alt, pitRecorded] }))];

describe("each project has a page of its own", () => {
  it("six of them, in the lap's order, each a file the build reads", () => {
    expect(PROJECTS.map((p) => p.id)).toEqual(all.map((p) => p.id));
    for (const { id } of PROJECTS) {
      const html = readFileSync(`${id}.html`, "utf8");
      expect(html).toContain(`<!--project-head:${id}-->`);
      expect(html).toContain(`<!--project-body:${id}-->`);
    }
  });

  it("explains it in full, from content.ts, without JavaScript", () => {
    for (const p of all) {
      const html = renderProjectBody(p.id);
      const d = details[p.id];
      for (const w of [p.title, p.limitation, ...p.words, ...d.about, ...d.steps.flatMap((s) => [s.title, s.text]), ...(d.checked ? [d.checked] : []), ...d.limits, ...d.built, found[p.id].title, found[p.id].note]) expect(html, `${p.id}: ${w}`).toContain(esc(w));
      for (const l of p.links ?? []) expect(html).toContain(`href="${esc(l.href)}"`);
    }
  });

  it("has one main heading, its name, and the ways out: the lap where it was left, the basic page and an email", () => {
    for (const p of all) {
      const html = renderProjectBody(p.id);
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${esc(p.title)}</h1>`));
      expect(html).toContain(`href="./#${p.id}"`);
      expect(html).toContain(`href="basic.html#${p.id}"`);
      expect(html).toContain(`href="mailto:${site.email}"`);
    }
  });

  it("the way back is the first thing in its header, and beside the next project at its end", () => {
    for (const p of all) {
      const html = renderProjectBody(p.id);
      const [header, main] = html.split("</header>");
      const links = [...header.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
      expect(links[0]).toContain('class="skip"');
      expect(links[1]).toContain("data-back");
      expect(header.replace(/<[^>]+>/g, "")).toContain(esc(lap.page.back));
      expect(main.match(/data-back/g), p.id).toHaveLength(1);
      expect(html.match(new RegExp(`<a [^>]*href="\\./#${p.id}"[^>]*data-back`, "g")), p.id).toHaveLength(2);
    }
  });

  it("no heading level is skipped, and no id is used twice", () => {
    for (const p of all) {
      const html = renderProjectBody(p.id);
      const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => +m[1]);
      levels.forEach((l, i) => expect(l - (levels[i - 1] ?? 0), `${p.id}, heading ${i + 1}`).toBeLessThanOrEqual(1));
      const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size, p.id).toBe(ids.length);
      for (const [, to] of html.matchAll(/href="#([^"]+)"/g)) expect(ids, p.id).toContain(to);
    }
  });

  it("names itself to search engines and link previews, with its own picture", () => {
    for (const p of all) {
      const head = renderProjectHead(p.id);
      expect(head).toContain(`<title>${esc(p.title)}, ${esc(site.name)}</title>`);
      expect(head).toContain(`<link rel="canonical" href="${site.url}/${p.id}.html">`);
      expect(head).toContain(`<meta property="og:image" content="${site.url}/projects/${p.id}.jpg">`);
      expect(head.match(/og:title/g)).toHaveLength(1);
      expect(existsSync(`public/projects/${p.id}.jpg`)).toBe(true);
      expect(existsSync(`public/projects/${p.id}.webp`)).toBe(true);
      expect(existsSync(`public/projects/${p.id}-tall.webp`)).toBe(true);
    }
  });

  it("leads on to the next project, and the last to the first", () => {
    all.forEach((p, i) => {
      const next = all[(i + 1) % all.length];
      expect(renderProjectBody(p.id)).toMatch(new RegExp(`<a[^>]* href="${next.id}\\.html"[^>]*>${esc(next.title)}</a>`));
    });
  });

  it("only the scam detector's has the checker on it", () => {
    for (const p of all) expect(renderProjectBody(p.id).includes("data-checker"), p.id).toBe(p.id === "scam-detection");
    expect(renderProjectBody("scam-detection")).toContain(esc(checkerCopy.title));
  });

  it("the lap and the basic page lead to it", () => {
    const [body, basic] = [renderLapBody(), renderBody()];
    for (const p of all) {
      expect(body.match(new RegExp(`<a class="pill(?: primary)?" data-goes="${p.id}" href="${p.id}\\.html"[^>]*>${esc(lap.details)}`, "g"))!.length, p.id).toBeGreaterThanOrEqual(2);
      expect(basic, p.id).toContain(`href="${p.id}.html"`);
      expect(body, p.id).not.toContain(`id="${p.id}-details"`);
    }
  });
});

describe("what each one found is what it said in the recording", () => {
  it("the simulator's odds", () => {
    const o = manifest("f1").outcomes as string[];
    const f = found["f1-simulator"];
    if (f.kind !== "bars") throw new Error(f.kind);
    expect(f.rows.map((r) => [r.name, r.detail, r.said])).toEqual([0, 1, 2, 3].map((i) => [o[4 * i + 1], o[4 * i + 2], o[4 * i + 3]]));
    f.rows.forEach((r) => expect(`${r.value}%`).toBe(r.said));
  });

  it("the lap comparison's gains, each to the driver who made it", () => {
    const r = manifest("delta");
    const f = found["lap-delta"];
    if (f.kind !== "sides") throw new Error(f.kind);
    expect(f.rows.map((x) => [x.name, x.said, x.to])).toEqual(r.rows.map((x: { name: string; gain: string; who: string | null }) => [x.name, x.gain, x.who === null ? null : x.who === "HAM" ? 0 : 1]));
    f.rows.forEach((x) => expect(x.said).toContain(x.gain.toFixed(2)));
  });

  it("the vehicle counter's totals, and how many are worth checking", () => {
    const { final, check } = manifest("traffic");
    const f = found["vehicle-counter"];
    if (f.kind !== "count") throw new Error(f.kind);
    expect(f.of).toBe(final.car + final.bus + final.truck);
    expect(f.marked).toBe(parseInt(check));
  });

  it("the scam detector's points", () => {
    const { issues, sum } = manifest("pit").scam;
    const f = found["scam-detection"];
    if (f.kind !== "sum") throw new Error(f.kind);
    expect(f.rows.map((r) => `+${r.points}`)).toEqual(issues.map((s: string) => s.split("\n")[0]));
    expect(sum).toContain(String(f.rows.reduce((a, r) => a + r.points, 0)));
  });

  it("the resume's skills, found and missing, and the score they come to", () => {
    const { skills, score } = manifest("pit").resume;
    const f = found["resume-analyzer"];
    if (f.kind !== "skills") throw new Error(f.kind);
    expect(f.rows).toHaveLength(skills.length);
    skills.forEach((s: string, i: number) => {
      const r = f.rows[i];
      expect(s.startsWith(r.name)).toBe(true);
      expect(r.times).toBe(s.includes("named twice") ? 2 : 1);
      expect(r.found).toBe(!s.includes("Not in the resume"));
    });
    const weight = (rows: typeof f.rows) => rows.reduce((a, r) => a + r.times, 0);
    expect(`${Math.round((100 * weight(f.rows.filter((r) => r.found))) / weight(f.rows))}%`).toBe(score);
  });

  it("the stock guess's record", () => {
    expect(manifest("pit").stock.reason).toContain("24 of the last 60 trading days");
    expect(found["stock-predict"].note).toContain("24 of the last 60 trading days");
  });
});

describe("the camera and the car behind the words", () => {
  it("a page opens on the shot its project is named over on the lap, and ends on the next one's", () => {
    PROJECTS.forEach((p, i) => {
      const beats = beatsOf(p.id);
      const next = PROJECTS[(i + 1) % PROJECTS.length];
      const [a, b] = [viewOf(p.id, beats.length - 0.5), viewOf(next.id, 0)];
      a.pos.forEach((v, k) => expect(v, `${p.id} → ${next.id}`).toBeCloseTo(b.pos[k], 1));
      expect(worldOf(p.id, beats.length - 0.5).project).toBe(next.id);
      expect(worldOf(p.id, 0.5).project).toBe(p.id);
    });
  });

  it("never jumps, and never goes into the car", () => {
    for (const p of PROJECTS) {
      const n = beatsOf(p.id).length;
      let was = viewOf(p.id, 0);
      for (let u = 0.01; u <= n; u += 0.01) {
        const v = viewOf(p.id, u);
        // The one cut is behind the recording, which covers it all.
        if (was && u - 0.01 < CUT(p.id) && u >= CUT(p.id)) was = v;
        expect(Math.hypot(...v.pos.map((x, k) => x - was.pos[k])), `${p.id} at ${u.toFixed(2)}`).toBeLessThan(Math.max(0.75, 0.08 * Math.hypot(...v.pos)));
        const [x, y, z] = v.pos;
        // The driver's own eyes are in the car, on purpose.
        if (!(p.id === "f1-simulator" && u > 0.6 && u < CUT(p.id))) expect(Math.abs(x) < 0.85 && y < 0.95 && Math.abs(z) < 2.3, `${p.id} at ${u.toFixed(2)}: ${v.pos}`).toBe(false);
        was = v;
      }
    }
  });
});
