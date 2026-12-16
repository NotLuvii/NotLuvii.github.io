import { about, chapters, education, greeting, lap, more, roles, site, thread, type Chapter } from "../content";
import { checker, esc, getTotals, link, renderHead } from "../render";
import { SPANS, type StopId } from "./chapters";

/* The 3D lap's HTML, written from src/content.ts at build time. Every word and figure is real text in the
   page, placed in the scroll track where its chapter plays: reading order is scroll order. The canvas
   behind it is decoration, hidden from screen readers. */

const stopLabel = (id: StopId) => lap.stops.find((s) => s.id === id)!.label;
const stopIndex = (id: StopId) => lap.stops.findIndex((s) => s.id === id);

/** A stop's section: a panel that holds still while the camera moves, then anything that follows it. */
function stop(id: StopId, panel: string, after = "", labelledBy = `${id}-title`) {
  return `
  <section class="stop stop-${id}" id="${id}" data-stop="${stopIndex(id)}" style="--span:${SPANS[id]}" aria-labelledby="${labelledBy}">
    <div class="stick"><div class="panel">${panel}
    </div></div>${after}
  </section>`;
}

function grid() {
  return stop(
    "grid",
    `
      <p class="eyebrow">${esc(site.name)} · ${esc(site.role)} · ${esc(site.city)}, ${esc(site.regionShort)}</p>
      <h1 id="grid-title" class="display" aria-label="${esc(greeting.label)}">${esc(greeting.lead)} ${esc(greeting.phrases[0])}</h1>
      <p class="lede">${esc(site.lede)}</p>
      <p class="actions">
        <a class="pill primary" href="#scam-detection">See the work</a>
        <a class="pill" href="${esc(site.resume)}" download>Resume <span class="pill-note">(PDF)</span></a>
      </p>`
  );
}

function totals() {
  const t = getTotals();
  return t
    ? `
      <dl class="totals"><div><dt>Cars</dt><dd>${t.car}</dd></div><div><dt>Buses</dt><dd>${t.bus}</dd></div><div><dt>Trucks</dt><dd>${t.truck}</dd></div></dl>`
    : "";
}

function sector(c: Chapter, threadLine?: string) {
  const id = c.id as StopId;
  const after = `${c.sequence === "scam" ? checker() : ""}${threadLine ? `
    <p class="thread-line">${esc(threadLine)}</p>` : ""}`;
  return stop(
    id,
    `
      <p class="eyebrow"><span class="sector">${esc(stopLabel(id))}</span> · ${esc(c.name)} · ${esc(c.year)}</p>
      <h2 id="${id}-title" class="title">${esc(c.headline)}</h2>
      <p class="lede">${esc(c.lede)}</p>
      <ol class="moments">${c.moments.map((m) => `
        <li><h3>${esc(m.title)}</h3><p>${esc(m.text)}</p></li>`).join("")}
      </ol>${c.sequence === "traffic" ? totals() : ""}
      <p class="limit"><span class="limit-label">${esc(lap.limits)}</span> ${esc(c.limitation)}</p>
      <p class="recorded">${esc(c.recorded)}${c.credit ? ` ${esc(c.credit)}` : ""}</p>
      <p class="links">${c.links.map((l) => link(l.label, l.href)).join("")}</p>`,
    after
  );
}

function pitLane() {
  const projects = more
    .map(
      (p) => `
        <li>
          <h3>${esc(p.title)}</h3>
          <p class="meta">${esc([p.kind, p.year].filter(Boolean).join(", "))}${p.note ? ` · ${esc(p.note)}` : ""}</p>
          <p>${esc(p.summary)}</p>${p.links ? `
          <p class="links">${p.links.map((l) => link(l.label, l.href)).join("")}</p>` : ""}
        </li>`
    )
    .join("");
  const stints = roles
    .map(
      (r) => `
        <li>
          <p class="when">${esc(r.period)}</p>
          <h3>${esc(r.title)}, ${esc(r.organization)}</h3>
          <p class="meta">${esc([r.about, r.place].filter(Boolean).join(" · "))}</p>
          <ul class="points">${r.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
        </li>`
    )
    .join("");
  return stop(
    "pit-lane",
    `
      <p class="eyebrow"><span class="sector">${esc(stopLabel("pit-lane"))}</span></p>
      <div id="more" class="block">
        <h2 id="pit-lane-title" class="title">Also built</h2>
        <ul class="projects">${projects}
        </ul>
      </div>
      <div id="experience" class="block">
        <h2 class="title">Experience</h2>
        <ol class="stints">${stints}
          <li>
            <p class="when">${esc(education.date)}</p>
            <h3>${esc(education.degree)}</h3>
            <p class="meta">${esc(education.school)} · ${esc(education.place)}</p>
            <p class="coursework">Coursework: ${esc(education.coursework)}</p>
          </li>
        </ol>
      </div>`
  );
}

function paddock() {
  return stop(
    "paddock",
    `
      <p class="eyebrow"><span class="sector">${esc(stopLabel("paddock"))}</span></p>
      <div id="about" class="block">
        <h2 id="paddock-title" class="title">About</h2>
        <p class="lede">${esc(about.interests)}</p>
        <h3>How I work</h3>
        <ul class="approach">${about.approach.map((a) => `<li>${esc(a.point)} <span class="from">From ${esc(a.from)}.</span></li>`).join("")}</ul>
        <h3>Skills</h3>
        <dl class="skills">${about.skills.map((g) => `<div><dt>${esc(g.group)}</dt><dd>${g.items.map(esc).join(", ")}</dd></div>`).join("")}</dl>
        <p class="also-used">Also: ${about.alsoUsed.map(esc).join(", ")}.</p>
      </div>`
  );
}

function finish() {
  return stop(
    "contact",
    `
      <p class="eyebrow"><span class="sector">${esc(stopLabel("contact"))}</span></p>
      <h2 id="contact-title" class="visually-hidden">Contact</h2>
      <p class="title contact-line">${esc(site.availability)}</p>
      <p class="contact-email"><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
      <p class="links">${link("LinkedIn", site.linkedin)}${link("GitHub", site.github)}<a class="text-link" href="${esc(site.resume)}" download>Resume (PDF)</a></p>
      <p class="actions"><a class="pill" href="#grid">${esc(lap.again)}</a></p>`
  );
}

export function renderLapBody() {
  const [scam, resume, traffic] = chapters;
  return `<header class="hud" data-hud>
  <a class="skip" href="basic.html">${esc(lap.skip)}</a>
  <a class="wordmark" href="#grid">${esc(site.name)}</a>
  <p class="counter" data-counter>${esc(lap.stops[0].label)} · 1 / ${lap.stops.length}</p>
  <span class="speed" data-speed aria-hidden="true"><span class="speed-value" data-speed-value>0</span> <span class="speed-unit">km/h</span><span class="speed-label">${esc(lap.speed)}</span></span>
  <a class="hud-link basic-link" href="basic.html">${esc(lap.basic)}</a>
  <a class="hud-link email" href="mailto:${esc(site.email)}">${esc(lap.emailMe)}</a>
</header>
<nav class="map" aria-label="${esc(lap.map)}">
  <svg class="map-trace" data-map aria-hidden="true" viewBox="0 0 160 160"></svg>
  <ol>${lap.stops.map((s, i) => `<li><a href="#${s.id}" data-stop-link="${i}"><span class="map-n" aria-hidden="true">${i + 1}</span><span class="map-label">${esc(s.label)}</span></a></li>`).join("")}</ol>
</nav>
<canvas id="gl" aria-hidden="true"></canvas>
<main id="track">${grid()}${sector(scam, thread.toResume)}${sector(resume, thread.toTraffic)}${sector(traffic)}${pitLane()}${paddock()}${finish()}
</main>`;
}

export const renderLapHead = () => renderHead().replace('<meta name="theme-color" content="#000000">', '<meta name="theme-color" content="#050505">');
