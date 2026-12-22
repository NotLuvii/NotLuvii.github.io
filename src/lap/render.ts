import { about, chapters, checkerCopy, education, greeting, labels, lap, more, roles, site, thread, type Chapter } from "../content";
import { checkerCard, esc, link, renderHead, totals } from "../render";
import { SPANS, type StopId } from "./chapters";
import type { PhotoSlot } from "./loading/parts";

/* The 3D lap's HTML, written from src/content.ts at build time. Every word and figure is real text in the
   page, placed in the scroll track where its chapter plays: reading order is scroll order. The canvas
   behind it is decoration, hidden from screen readers. */

/** The size of every model, photo and texture the lap loads, for its loader to count real bytes against
    (from src/build/asset-sizes.ts, at build time). */
let assetSizes_: Record<string, number> = {};
export const setAssetSizes = (s: Record<string, number>) => {
  assetSizes_ = s;
};
/** The photos on the lap and their slots (from public/photos/photos.json, at build time). */
let photoList: PhotoSlot[] = [];
export const setPhotoList = (list: PhotoSlot[]) => {
  photoList = list.map(({ id, file, slot }) => ({ id, file, slot }));
};
/** JSON for a script element: no `<` in it can close the script. */
const inlineJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

const stopLabel = (id: StopId) => lap.stops.find((s) => s.id === id)!.label;
const stopIndex = (id: StopId) => lap.stops.findIndex((s) => s.id === id);

/** A stop's section: its panels, each holding still through an equal share of the stop while the camera
    moves (each in a .stick of its own), then anything that follows them. */
function stop(id: StopId, panels: string[], after = "", labelledBy = `${id}-title`) {
  return `
  <section class="stop stop-${id}" id="${id}" data-stop="${stopIndex(id)}" style="--span:${SPANS[id]}" aria-labelledby="${labelledBy}">${panels
    .map(
      (panel) => `
    <div class="stick"><div class="panel">${panel}
    </div></div>`
    )
    .join("")}${after}
  </section>`;
}

function grid() {
  return stop("grid", [
    `
      <p class="eyebrow">${esc(site.name)} · ${esc(site.role)} · ${esc(site.city)}, ${esc(site.regionShort)}</p>
      <h1 id="grid-title" class="display" aria-label="${esc(greeting.label)}">${esc(greeting.lead)} ${esc(greeting.phrases[0])}</h1>
      <p class="lede">${esc(site.lede)}</p>
      <p class="actions">
        <a class="pill primary" href="#scam-detection">${esc(labels.seeWork)}</a>
        <a class="pill" href="${esc(site.resume)}" download>${esc(labels.resume)} <span class="pill-note">${esc(labels.pdf)}</span></a>
      </p>`,
  ]);
}

/** The scam detector's checker, in a sheet over Sector 1; its code loads the first time it opens. */
const checkerSheet = () => `
    <dialog class="sheet try" id="try" aria-labelledby="try-title">
      <h2 id="try-title" class="title" tabindex="-1">${esc(checkerCopy.title)}</h2>${checkerCard()}
      <p class="actions"><button type="button" class="pill sheet-close" data-close>${esc(lap.close)}</button></p>
    </dialog>`;

function sector(c: Chapter, threadLine?: string) {
  const id = c.id as StopId;
  const scam = c.sequence === "scam";
  const after = `${scam ? checkerSheet() : ""}${threadLine ? `
    <p class="thread-line">${esc(threadLine)}</p>` : ""}`;
  return stop(
    id,
    [
      `
      <p class="eyebrow"><span class="sector">${esc(stopLabel(id))}</span> · ${esc(c.name)} · ${esc(c.year)}</p>
      <h2 id="${id}-title" class="title">${esc(c.headline)}</h2>
      <p class="lede">${esc(c.lede)}</p>
      <ol class="moments">${c.moments.map((m) => `
        <li><h3>${esc(m.title)}</h3><p>${esc(m.text)}</p></li>`).join("")}
      </ol>${c.sequence === "traffic" ? totals() : ""}
      <p class="limit"><span class="limit-label">${esc(lap.limits)}</span> ${esc(c.limitation)}</p>
      <p class="recorded">${esc(c.recorded)}${c.credit ? ` ${esc(c.credit)}` : ""}</p>
      <p class="links">${c.links.map((l) => link(l.label, l.href)).join("")}</p>${scam ? `
      <p class="actions"><button type="button" class="pill" data-opens="try" aria-haspopup="dialog">${esc(checkerCopy.title)}</button></p>` : ""}`,
    ],
    after
  );
}

/** A project's sheet id, from its title: "F1 Driver Performance Indicator" → project-f1-driver-performance-indicator. */
const sheetId = (title: string) => `project-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/** The pit lane: a garage per project, in content order, each a button that opens the project's sheet. */
function pitLane() {
  const garages = more
    .map(
      (p, i) => `
        <li data-garage="${i}">
          <button type="button" class="garage" data-opens="${sheetId(p.title)}" aria-haspopup="dialog"><span class="garage-title">${esc(p.title)}</span><span class="garage-meta">${esc([p.kind, p.year].filter(Boolean).join(", "))}</span></button>
        </li>`
    )
    .join("");
  const sheets = more
    .map((p) => {
      const id = sheetId(p.title);
      return `
    <dialog class="sheet" id="${id}" aria-labelledby="${id}-title">
      <h2 id="${id}-title" class="title" tabindex="-1">${esc(p.title)}</h2>
      <p class="meta">${esc([p.kind, p.year].filter(Boolean).join(", "))}${p.note ? ` · ${esc(p.note)}` : ""}</p>
      <p>${esc(p.summary)}</p>${p.links ? `
      <p class="links">${p.links.map((l) => link(l.label, l.href)).join("")}</p>` : ""}
      <p class="actions"><button type="button" class="pill sheet-close" data-close>${esc(lap.close)}</button></p>
    </dialog>`;
    })
    .join("");
  return stop(
    "pit-lane",
    [
      `
      <p class="eyebrow"><span class="sector">${esc(stopLabel("pit-lane"))}</span></p>
      <div id="more" class="block">
        <h2 id="pit-lane-title" class="title">${esc(labels.alsoBuilt)}</h2>
        <ol class="garages">${garages}
        </ol>
      </div>`,
    ],
    sheets
  );
}

/** The paddock: where Luvneet has worked and studied, then who they are and how they work. */
function paddock() {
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
    "paddock",
    [
      `
      <p class="eyebrow"><span class="sector">${esc(stopLabel("paddock"))}</span></p>
      <div id="experience" class="block">
        <h2 id="experience-title" class="title">${esc(labels.experience)}</h2>
        <ol class="stints">${stints}
          <li>
            <p class="when">${esc(education.date)}</p>
            <h3>${esc(education.degree)}</h3>
            <p class="meta">${esc(education.school)} · ${esc(education.place)}</p>
            <p class="coursework">${esc(labels.coursework)} ${esc(education.coursework)}</p>
          </li>
        </ol>
      </div>`,
      `
      <div id="about" class="block">
        <h2 id="paddock-title" class="title">${esc(labels.about)}</h2>
        <p class="lede">${esc(about.interests)}</p>
        <h3>${esc(labels.howIWork)}</h3>
        <ul class="approach">${about.approach.map((a) => `<li>${esc(a.point)} <span class="from">${esc(labels.from)} ${esc(a.from)}.</span></li>`).join("")}</ul>
        <h3>${esc(labels.skills)}</h3>
        <dl class="skills">${about.skills.map((g) => `<div><dt>${esc(g.group)}</dt><dd>${g.items.map(esc).join(", ")}</dd></div>`).join("")}</dl>
        <p class="also-used">${esc(labels.alsoUsed)} ${about.alsoUsed.map(esc).join(", ")}.</p>
      </div>`,
    ],
    "",
    "experience-title paddock-title"
  );
}

function finish() {
  return stop("contact", [
    `
      <p class="eyebrow"><span class="sector">${esc(stopLabel("contact"))}</span></p>
      <h2 id="contact-title" class="visually-hidden">${esc(labels.contact)}</h2>
      <p class="title contact-line">${esc(site.availability)}</p>
      <p class="contact-email"><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
      <p class="links">${link(labels.linkedin, site.linkedin)}${link(labels.github, site.github)}<a class="text-link" href="${esc(site.resume)}" download>${esc(labels.resumePdf)}</a></p>
      <p class="actions"><a class="pill" href="#grid">${esc(lap.again)}</a></p>`,
  ]);
}

export function renderLapBody() {
  const [scam, resume, traffic] = chapters;
  return `<header class="hud" data-hud>
  <a class="skip" href="basic.html">${esc(lap.skip)}</a>
  <a class="wordmark" href="#grid">${esc(site.name)}</a>
  <p class="counter" data-counter>${esc(lap.stops[0].label)} · 1 / ${lap.stops.length}</p>
  <span class="speed" data-speed aria-hidden="true"><span class="speed-value" data-speed-value>0</span> <span class="speed-unit">${esc(lap.kmh)}</span><span class="speed-label">${esc(lap.speed)}</span></span>
  <button type="button" class="hud-link sound-toggle" data-sound aria-pressed="false"><span class="sound-label">${esc(lap.sound.toggle)}</span></button>
  <a class="hud-link basic-link" href="basic.html">${esc(lap.basic)}</a>
  <a class="hud-link email" href="mailto:${esc(site.email)}">${esc(lap.emailMe)}</a>
  <div class="loader" data-loader role="progressbar" aria-label="${esc(lap.loading)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="loader-bar"></span><span class="loader-value" aria-hidden="true">0%</span></div>
  <div class="entry" data-entry role="group" aria-label="${esc(lap.sound.group)}" hidden><button type="button" class="pill" data-enter="on">${esc(lap.sound.on)}</button><button type="button" class="pill" data-enter="off">${esc(lap.sound.off)}</button></div>
  <div role="status"><div class="slow" data-slow hidden><p>${esc(lap.slow.note)}</p><a href="basic.html">${esc(lap.slow.basic)}</a><button type="button" data-stay>${esc(lap.slow.stay)}</button></div></div>
</header>
<nav class="map" aria-label="${esc(lap.map)}">
  <svg class="map-trace" data-map aria-hidden="true" viewBox="0 0 160 160"></svg>
  <ol>${lap.stops.map((s, i) => `<li><a href="#${s.id}" data-stop-link="${i}"><span class="map-n" aria-hidden="true">${i + 1}</span><span class="map-label">${esc(s.label)}</span></a></li>`).join("")}</ol>
</nav>
<canvas id="gl" aria-hidden="true"></canvas>
<script type="application/json" id="lap-sizes">${inlineJson(assetSizes_)}</script>
<script type="application/json" id="lap-photos">${inlineJson(photoList)}</script>
<div class="veil" data-veil aria-hidden="true"></div>
<div class="carry" aria-hidden="true">${[...Array(Math.max(thread.phrases.length, thread.skills.length)).keys()].map((i) => `<span class="carried" data-carried="${i}"></span>`).join("")}</div>
<div class="pins" aria-hidden="true">${more.map((p, i) => `<button type="button" class="pin" tabindex="-1" data-pin="${i}" data-opens="${sheetId(p.title)}">${esc(p.title)}</button>`).join("")}</div>
<main id="track">${grid()}${sector(scam, thread.toResume)}${sector(resume, thread.toTraffic)}${sector(traffic)}${pitLane()}${paddock()}${finish()}
</main>`;
}

export const renderLapHead = () => renderHead().replace('<meta name="theme-color" content="#000000">', '<meta name="theme-color" content="#050505">');
