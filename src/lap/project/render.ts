import { chapters, checkerCopy, details, found, labels, lap, pit, pitRecorded, site, type Found } from "../../content";
import { checkerCard, esc, headOf, link, pitStill, stillSize, totals } from "../../render";
import { long, sizesTag } from "../render";
import { type Beat, beatsOf, indexOf, nextOf, type PartKey, placeOf, PROJECTS } from "./beats";

/* A project's own page, written from src/content.ts at build time: real text, in order, that reads without JavaScript.
   Where motion is welcome its panels stand over the lap's car (main.ts), as the lap's own do. */

/** What a chapter and a pit lane project both have, by the same names. */
function facts(id: string) {
  const c = chapters.find((c) => c.id === id);
  if (c)
    return {
      headline: c.headline as string | undefined,
      lede: c.lede,
      limitation: c.limitation,
      links: c.links,
      recorded: `${c.recorded}${c.credit ? ` ${c.credit}` : ""}`,
      moments: c.moments.map((m, i) => {
        const [w, h] = stillSize(c, i);
        return { title: m.title as string | undefined, text: m.text, alt: m.alt, still: `<img class="still" src="sequences/${c.sequence}/still-${i + 1}.webp" width="${w}" height="${h}" alt="${esc(m.alt)}" loading="lazy" decoding="async">` };
      }),
      sequence: c.sequence,
      why: lap.car.why[id as keyof typeof lap.car.why] as { part: string; name: string; text: string },
    };
  const i = pit.findIndex((p) => p.id === id);
  const p = pit[i];
  return {
    headline: undefined,
    lede: p.summary,
    limitation: p.limitation,
    links: p.links ?? [],
    recorded: pitRecorded,
    moments: [{ title: undefined, text: p.shows, alt: p.alt, still: pitStill(i).replace("<img ", '<img class="still" ') }],
    sequence: "pit",
    why: lap.car.whyPit[id as keyof typeof lap.car.whyPit] as { part: string; name: string; text: string },
  };
}

/** The recording's findings, drawn: everything in it is text too. */
export function figure(f: Found): string {
  const key = (names: readonly string[]) => `<p class="key">${names.map((n, i) => `<span class="key-${i}">${esc(n)}</span>`).join(" ")}</p>`;
  const share = (v: number) => +v.toFixed(4);
  switch (f.kind) {
    case "bars": {
      const most = Math.max(...f.rows.map((r) => r.value));
      return `<ul class="fig bars">${f.rows.map((r) => `<li style="--v:${share(r.value / most)}"><span class="fig-name">${esc(r.name)}${r.detail ? `<span class="fig-detail">, ${esc(r.detail)}</span>` : ""}</span> <strong>${esc(r.said)}</strong><i></i></li>`).join("")}</ul>`;
    }
    case "sides": {
      const most = Math.max(...f.rows.map((r) => r.gain));
      return `${key([...f.sides, lap.tower.close])}<ul class="fig sides">${f.rows
        .map((r) => `<li data-to="${r.to ?? "none"}" style="--v:${share(r.gain / most)}"><span class="fig-name">${esc(r.name)}</span> <i></i> <strong>${esc(r.said)}</strong><span class="visually-hidden">, ${esc(r.to === null ? lap.tower.close : f.sides[r.to])}</span></li>`)
        .join("")}</ul>`;
    }
    case "count":
      return `${key(f.key)}<div class="fig count" aria-hidden="true">${Array.from({ length: f.of }, (_, i) => `<i${i < f.marked ? ' class="on"' : ""}></i>`).join("")}</div>${totals()}`;
    case "sum": {
      const all = f.rows.reduce((a, r) => a + r.points, 0);
      let from = 0;
      return `<ul class="fig sum" style="--limit:${share(f.limit / all)}">${f.rows
        .map((r) => {
          const li = `<li style="--from:${share(from / all)};--v:${share(r.points / all)}"><span class="fig-name">${esc(r.name)}</span> <strong>+${r.points}</strong><i></i></li>`;
          from += r.points;
          return li;
        })
        .join("")}</ul><p class="sum-limit" style="--limit:${share(f.limit / all)}"><span>${esc(f.total)}: ${f.limit}</span></p>`;
    }
    case "skills":
      return `${key(f.key)}<ul class="fig skills-found">${f.rows.map((r) => `<li${r.found ? "" : ' class="missing"'} style="flex-grow:${r.times}">${esc(r.name)}<span class="visually-hidden">, ${esc(f.key[r.found ? 0 : 1])}</span></li>`).join("")}</ul>`;
  }
}

function words(id: string, b: Beat): string {
  const f = facts(id);
  const d = details[id];
  const p = PROJECTS[indexOf(id)];
  switch (b.kind) {
    case "name":
      return `
      <p class="which">${esc(lap.project)} ${indexOf(id) + 1} ${esc(lap.of)} ${PROJECTS.length}</p>
      <h1 class="title project"${long(p.name)} id="title">${esc(p.name)}</h1>
      <p class="kind">${esc(p.kind)}</p>`;
    case "what":
      return `${f.headline ? `
      <h2 class="title">${esc(f.headline)}</h2>
      <p class="lede">${esc(f.lede)}</p>` : `
      <h2 class="title">${esc(lap.page.parts.what)}</h2>
      <p class="lede">${esc(f.lede)}</p>`}
      <p class="links">${f.links.map((l) => link(l.label, l.href)).join("")}</p>
      <p class="why" data-part="${f.why.part}"><strong>${esc(f.why.name)}:</strong> ${esc(f.why.text)}</p>`;
    case "about":
      return d.about.map((t, i) => `
      <p class="${i ? "lede" : "lede lead"}">${esc(t)}</p>`).join("");
    case "run": {
      const m = f.moments[b.nth];
      return `${m.still}${b.nth === 0 ? `
      <h2 class="${m.title ? "visually-hidden" : "title"}">${esc(lap.page.parts.run)}</h2>` : ""}${m.title ? `
      <h3 class="title">${esc(m.title)}</h3>` : ""}
      <p class="lede">${esc(m.text)}</p>`;
    }
    case "step": {
      const s = d.steps[b.nth];
      return `${b.nth === 0 ? `
      <h2 class="visually-hidden">${esc(lap.steps)}</h2>` : ""}
      <p class="which"><span class="step-of">${esc(lap.page.step)} ${b.nth + 1} ${esc(lap.of)} ${d.steps.length}</span></p>
      <h3 class="title">${esc(s.title)}</h3>
      <p class="lede">${esc(s.text)}</p>`;
    }
    case "found":
      return `
      <h2 class="title">${esc(found[id].title)}</h2>
      ${figure(found[id])}
      <p class="lede">${esc(found[id].note)}</p>`;
    case "checked":
      return `
      <h2 class="title">${esc(lap.checked)}</h2>
      <p class="lede">${esc(d.checked!)}</p>`;
    case "limits":
      return `
      <h2 class="title">${esc(d.limits.length ? lap.alsoLimits : labels.knownLimitation)}</h2>
      <p class="lede">${esc(f.limitation)}</p>${d.limits.map((l) => `
      <p class="lede">${esc(l)}</p>`).join("")}`;
    case "built":
      return `
      <h2 class="which">${esc(lap.built)}</h2>
      <ul class="built">${d.built.map((t) => `<li>${esc(t)}</li>`).join(" ")}</ul>
      <p class="links">${f.links.map((l) => link(l.label, l.href)).join("")}</p>
      <p class="fine">${esc(f.recorded)}</p>`;
    case "next": {
      const n = nextOf(id);
      return `
      <h2 class="which">${esc(lap.page.next)}</h2>
      <p class="title project"${long(n.name)}><a class="on-to" href="${n.id}.html">${esc(n.name)}</a></p>
      <p class="kind">${esc(n.kind)}</p>
      <p class="links"><a class="pill" href="./#${id}" data-back>${esc(lap.page.back)}</a></p>`;
    }
    case "try":
      return `
      <h2 class="title" id="try-title">${esc(checkerCopy.title)}</h2>${checkerCard()}`;
  }
}

export function renderProjectBody(id: string): string {
  const beats = beatsOf(id);
  const f = facts(id);
  const parts = [...new Set(beats.map((b) => b.part))];
  const seen = new Set<PartKey>();
  const anchor = (b: Beat) => (seen.has(b.part) ? "" : (seen.add(b.part), ` id="${b.part}"`));
  return `<header class="hud" data-hud>
  <a class="skip" href="basic.html#${id}">${esc(lap.skip)}</a>
  <a class="back" href="./#${id}" data-back aria-keyshortcuts="Escape"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5 4 8l5.5 5.5M4 8h10"/></svg><span>${esc(lap.page.backShort)}<span class="back-to">${esc(lap.page.back.slice(lap.page.backShort.length))}</span></span></a>
  <a class="wordmark" href="./">${esc(site.name)}</a>
  <button type="button" class="hud-link sound-toggle" data-sound aria-pressed="false"><span class="sound-label">${esc(lap.sound.toggle)}</span></button>
  <a class="hud-link basic-link" href="basic.html#${id}">${esc(lap.basic)}</a>
  <a class="hud-link email" href="mailto:${esc(site.email)}">${esc(lap.emailMe)}</a>
</header>
<nav class="map" aria-label="${esc(lap.page.map)}">
  <ol style="--n:${parts.length}">${parts.map((k) => `<li><a href="#${k}" data-part-link="${k}"><span class="map-label">${esc(lap.page.parts[k])}</span></a></li>`).join("")}</ol>
</nav>
<canvas id="gl" aria-hidden="true"></canvas>
${sizesTag()}
<div class="veil shot" data-veil aria-hidden="true"></div>
<div class="reel" data-reel="${f.sequence}" aria-hidden="true" hidden><canvas></canvas></div>
<main id="track" data-project-page="${id}"><article class="stop" aria-labelledby="title">${beats
    .map((b, i) =>
      b.length === 0
        ? `
    <section class="by" data-beat="${i}"${anchor(b)} aria-labelledby="try-title"><div class="words">${words(id, b)}
    </div></section>`
        : `
    <div class="stick" data-beat="${i}"${anchor(b)} style="--len:${b.length}"><div class="panel is-${b.kind}" data-side="${b.side}"${b.kind === "next" ? ` data-project="${nextOf(id).id}"` : ""}><div class="page"><div class="words">${words(id, b)}
    </div></div>${b.kind === "what" ? '<svg class="leaders" data-leaders aria-hidden="true"><path/><circle r="4"/></svg>' : ""}</div></div>`
    )
    .join("")}
</article></main>`;
}

/** What the page's own element says of it before anything loads: its colour, and its picture. */
export const projectAttributes = (id: string) => `data-at="${placeOf(id)}" data-project="${id}"`;

export function renderProjectHead(id: string): string {
  const p = PROJECTS[indexOf(id)];
  const f = facts(id);
  return `${headOf({ title: `${p.name}, ${site.name}`, description: f.lede, path: `${id}.html`, image: `projects/${id}.jpg`, alt: f.moments[0].alt })}
<style>.veil.shot{background-image:url("projects/${id}.webp")}@media (max-aspect-ratio:1/1){.veil.shot{background-image:url("projects/${id}-tall.webp")}}</style>`;
}
