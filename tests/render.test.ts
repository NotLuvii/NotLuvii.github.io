import { describe, expect, it } from "vitest";
import { atWork, chapters, lap, more, pit, roles, site } from "../src/content";
import { esc, renderBody, renderHead, setTotals } from "../src/render";
import { counter } from "../src/content";

const body = renderBody();

describe("the page as written at build time", () => {
  it("has one h1, and the chapters in order, each an article with its h2", () => {
    expect(body.match(/<h1\b/g)).toHaveLength(1);
    const ids = [...body.matchAll(/<article class="chapter" id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(chapters.map((c) => c.id));
    for (const c of chapters) expect(body).toContain(`<h2 id="${c.id}-title" class="chapter-title">${esc(c.headline)}</h2>`);
  });

  it("reads without JavaScript: every moment is a still with its caption", () => {
    for (const c of chapters) {
      for (const [i, m] of c.moments.entries()) {
        expect(body).toContain(`src="sequences/${c.sequence}/still-${i + 1}.webp"`);
        expect(body).toContain(`alt="${esc(m.alt)}"`);
        expect(body).toContain(`<h3>${esc(m.title)}</h3>`);
        expect(body).toContain(`<p>${esc(m.text)}</p>`);
      }
      expect(body).toContain(esc(c.limitation));
    }
  });

  it("shows the pit lane's projects each with its picture, its words and its limitation, the checker with its own", () => {
    for (const [i, p] of pit.entries()) {
      const html = body.match(new RegExp(`<li class="tool" id="${p.id}"[\\s\\S]*?<!--/tool-->`))![0];
      expect(html).toContain(`src="sequences/pit/still-${i + 1}.webp"`);
      for (const w of [p.title, p.summary, p.shows, p.alt, p.limitation]) expect(html, w).toContain(esc(w));
      expect(html.includes("data-checker")).toBe(!!p.tryIt);
    }
    expect(body.match(/data-checker/g)).toHaveLength(1);
  });

  it("lists the smaller projects, and with the experience what was built at work", () => {
    const text = body.replace(/<[^>]+>/g, "");
    for (const p of [...more, ...atWork]) for (const w of [p.title, p.summary]) expect(text).toContain(esc(w));
    expect(body.indexOf(esc(atWork[0].title))).toBeGreaterThan(body.indexOf('id="experience"'));
  });

  it("keeps every role and its points, word for word", () => {
    // Compared as text: the percentages are wrapped in spans so they can count up.
    const text = body.replace(/<[^>]+>/g, "");
    for (const r of roles) {
      expect(text).toContain(`${esc(r.title)}, ${esc(r.organization)}`);
      for (const p of r.points) expect(text).toContain(esc(p));
    }
  });

  it("marks each percentage in the roles so it can count up, with its true value", () => {
    const marked = [...body.matchAll(/<span class="figure" data-to="(\d+)">(\d+)%<\/span>/g)];
    expect(marked.length).toBeGreaterThan(0);
    for (const [, to, shown] of marked) expect(shown).toBe(to);
  });

  it("writes the vehicle counter's totals from its manifest, not zeros", () => {
    setTotals({ car: 32, bus: 3, truck: 1 });
    const b = renderBody();
    expect(b).toContain("<dd data-car>32</dd>");
    expect(b).toContain("<dd data-bus>3</dd>");
    expect(b).toContain("<dd data-truck>1</dd>");
  });

  it("states the traffic totals in its text, outside anything hidden from screen readers", () => {
    setTotals({ car: 32, bus: 3, truck: 1 });
    const seen = renderBody().replace(/<(\w+)\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g, "");
    const pairs = [...seen.matchAll(/<dl class="totals">([\s\S]*?)<\/dl>/g)].flatMap((m) => [...m[1].matchAll(/<dt>([^<]*)<\/dt><dd>([^<]*)<\/dd>/g)].map((p) => [p[1], p[2]]));
    expect(pairs).toEqual([[counter.car, "32"], [counter.bus, "3"], [counter.truck, "1"]]);
    expect(seen).toContain(esc(counter.final));
  });

  it("opens outside links in a new tab, and says so", () => {
    const external = [...body.matchAll(/<a [^>]*href="https?:[^"]*"[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]).filter((a) => !a.includes("mailto"));
    expect(external.length).toBeGreaterThan(8);
    for (const a of external) {
      expect(a).toContain('target="_blank"');
      expect(a).toContain('rel="noopener"');
      expect(a).toContain("(opens in a new tab)");
    }
  });

  it("has the contact details and the resume", () => {
    expect(body).toContain(`mailto:${site.email}`);
    expect(body).toContain(`href="${site.resume}" download`);
    expect(body).toContain(esc(site.availability));
  });

  it("describes the page for search and sharing", () => {
    const head = renderHead();
    expect(head).toContain("<title>Luvneet Bamrah: Software that shows its work</title>");
    expect(head).toContain(esc(site.description));
  });

  it("has a place for every stop of the lap, so a link to one lands there too", () => {
    for (const s of lap.stops.slice(1)) expect(body.match(new RegExp(`id="${s.id}"`, "g")), s.id).toHaveLength(1);
  });
});
