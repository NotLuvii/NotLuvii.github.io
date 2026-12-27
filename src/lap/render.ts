import { about, atWork, chapters, checkerCopy, education, greeting, labels, lap, pit, pitRecorded, roles, site, type Chapter, type PitProject, type Role } from "../content";
import { aboutProject, checkerCard, entry, esc, link, notesOf, pitStill, renderHead, stepsOf, stillSize, totals } from "../render";
import { beatAt, BEATS, globalT, isName, panelFrom, SPANS, type StopId } from "./chapters";
import { PATH } from "./path";

/* The 3D lap's HTML, written from src/content.ts at build time. Every word and figure is real text in the
   page, in the order the lap shows it. Each stop shows one short panel at a time beside its set; what is
   longer (how a tool works, the whole of a job) is a button away, in a sheet. The canvas behind it all is
   decoration, hidden from screen readers. */

/** The size of every model and texture the lap loads, for its loader to count real bytes against
    (from src/build/asset-sizes.ts, at build time). */
let assetSizes_: Record<string, number> = {};
export const setAssetSizes = (s: Record<string, number>) => {
  assetSizes_ = s;
};
/** JSON for a script element: no `<` in it can close the script. */
const inlineJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

const stopIndex = (id: StopId) => lap.stops.findIndex((s) => s.id === id);
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(", ");

/** A panel's words, and the id of the place they make on the page (for links to it). */
type Beat = { html: string; id?: string; why?: Why; lines?: number; /** The project it is about: a press on it opens that one's sheet (pick.ts). */ project?: string };
/** Why a part of the car stands in front of a panel's subject: a line of words, with a line to the part. */
type Why = { part: string; name: string; text: string };
/** The lines from a panel's labels to the car (pins.ts draws them), one for each. */
const leaders = (n: number) => `<svg class="leaders" data-leaders aria-hidden="true">${'<path/><circle r="4"/>'.repeat(n)}</svg>`;

/** The side of the screen a panel stands on. A project's name stands along the foot, under the whole of the car, and
    what is said about it at the left of the part, which has the middle; elsewhere, the side its shot leaves free. */
export function sideOf(stop: StopId, beat: number): "left" | "right" | "whole" | "foot" | "beside" {
  if (isName(stop, beat)) return "foot";
  if (stop === "pit-lane" || chapters.some((c) => c.id === stop)) return "beside";
  const { shift } = PATH(globalT(stopIndex(stop), beatAt(stop, beat + 0.5)));
  return shift > 0.3 ? "left" : shift < -0.3 ? "right" : "whole";
}

/** A stop's section: its panels, each as tall as it lasts, then its sheets. */
function stop(id: StopId, beats: Beat[], sheets = "", labelledBy = `${id}-title`) {
  if (beats.length !== BEATS[id]) throw new Error(`${id} shows ${beats.length} panels; src/lap/chapters.ts gives it ${BEATS[id]}`);
  return `
  <section class="stop stop-${id}" id="${id}" data-stop="${stopIndex(id)}" style="--span:${SPANS[id]}" aria-labelledby="${labelledBy}">${beats
    .map(
      (b, i) => `
    <div class="stick"${b.id ? ` id="${b.id}"` : ""}${id === "pit-lane" ? ` style="flex-grow:${+(panelFrom(id, i + 1) - panelFrom(id, i)).toFixed(3)}"` : ""}><div class="panel" data-side="${sideOf(id, i)}"${b.project ? ` data-project="${b.project}-details"` : ""}><div class="page"><div class="words">${b.html}${b.why ? `
      <p class="why" data-part="${b.why.part}"><strong>${esc(b.why.name)}:</strong> ${esc(b.why.text)}</p>` : ""}
    </div></div>${b.why || b.lines ? leaders(b.lines ?? 1) : ""}</div></div>`
    )
    .join("")}${sheets}
  </section>`;
}

const opens = (sheet: string, label: string, cls = "pill") => `<button type="button" class="${cls}" data-opens="${sheet}" aria-haspopup="dialog">${esc(label)}</button>`;

function sheet(id: string, title: string, body: string, cls = "") {
  return `
    <dialog class="sheet${cls}" id="${id}" aria-labelledby="${id}-title">
      <h2 id="${id}-title" class="title" tabindex="-1">${esc(title)}</h2>${body}
      <p class="actions"><button type="button" class="pill sheet-close" data-close>${esc(lap.close)}</button></p>
    </dialog>`;
}

function grid() {
  return stop("grid", [
    {
      html: `
      <h1 id="grid-title" class="display" aria-label="${esc(greeting.label)}">${esc(greeting.lead)} ${esc(greeting.phrases[0])}</h1>
      <p class="lede">${esc(lap.intro)} ${esc(site.lede)}</p>
      <p class="actions">
        <a class="pill primary" href="#f1-simulator">${esc(labels.seeWork)}</a>
        <a class="pill" href="${esc(site.resume)}" download>${esc(labels.resume)} <span class="pill-note">${esc(labels.pdf)}</span></a>
      </p>`,
    },
  ]);
}

/** A project explained in full: what it is and what for, `shows` (its pictures), how it works, how it was checked,
    what it can't do and what it is built with. Its links stay in sight with the way out. */
function explained(p: { id: string; name: string; kind: string; lede: string; limitation: string; recorded: string; links: string; tryIt?: boolean }, shows: string) {
  return `
    <dialog class="sheet wide deep" id="${p.id}-details" aria-labelledby="${p.id}-details-title">
      <header class="deep-head">
        <h2 id="${p.id}-details-title" class="title" tabindex="-1">${esc(p.name)}</h2>
        <p class="kind">${esc(p.kind)}</p>
      </header>
      <div class="deep-about"><p class="lede">${esc(p.lede)}</p>${aboutProject(p.id)}</div>${shows}${stepsOf(p.id, 3)}${notesOf(p.id, 3, p.limitation)}
      <p class="fine">${esc(p.recorded)}</p>
      <div class="deep-foot"><p class="links">${p.links}</p><p class="actions">${p.tryIt ? opens("try", checkerCopy.title, "pill primary") : ""}<button type="button" class="pill sheet-close" data-close>${esc(lap.close)}</button></p></div>
    </dialog>`;
}

function workings(c: Chapter) {
  return explained(
    { ...c, kind: join(c.kind, c.year), recorded: `${c.recorded}${c.credit ? ` ${c.credit}` : ""}`, links: links(c) },
    `
      <ol class="moments">${c.moments
        .map((m, i) => {
          const [w, h] = stillSize(c, i);
          return `
        <li><img src="sequences/${c.sequence}/still-${i + 1}.webp" width="${w}" height="${h}" alt="${esc(m.alt)}" loading="lazy" decoding="async"><h3>${esc(m.title)}</h3><p>${esc(m.text)}</p></li>`;
        })
        .join("")}
      </ol>`
  );
}
const links = (p: Pick<PitProject, "links">) => (p.links ?? []).map((l) => link(l.label, l.href)).join("");

/** The scam detector's checker; its code loads the first time it opens. */
const checkerSheet = () => sheet("try", checkerCopy.title, checkerCard(), " try");

/** Which of all the projects one is. */
const nth = (i: number) => `<p class="which">${esc(lap.project)} ${i + 1} ${esc(lap.of)} ${chapters.length + pit.length}</p>`;

/** A tool, in three: what it is; what it does, with the part of the car that does the same; and its limits. Its name
    goes over from the first to the second (glide.ts). */
function tool(c: Chapter, i: number) {
  const id = c.id as StopId;
  return stop(
    id,
    [
      {
        project: id,
        html: `${i === 0 ? `
      <h2 class="visually-hidden">${esc(lap.acts[0].label)}</h2>` : ""}
      ${nth(i)}
      <h3 id="${id}-title" class="title project" data-name>${esc(c.name)}</h3>
      <div class="named"><p class="kind">${esc(join(c.kind, c.year))}</p>${opens(`${id}-details`, lap.details)}</div>`,
      },
      {
        project: id,
        why: lap.car.why[id as keyof typeof lap.car.why],
        html: `
      <p class="which" data-name>${esc(c.name)}</p>
      <h4 class="title">${esc(c.headline)}</h4>
      <p class="lede">${esc(c.short)}</p>
      <p class="actions">${opens(`${id}-details`, lap.details)}</p>`,
      },
      {
        project: id,
        html: `${c.sequence === "traffic" ? totals() : ""}
      ${c.sequence === "traffic" ? "" : `<p class="which" data-name>${esc(c.name)}</p>
      `}<h4 class="subtitle">${esc(lap.limits)}</h4>
      <p class="lede">${esc(c.shortLimit)}</p>
      <p class="links">${links(c)}</p>`,
      },
    ],
    workings(c)
  );
}

/** The pit lane: a project at a time, in two: what it is, and what it does, with the part of the car that does the
    same and the project running beside it. */
function pitLane() {
  const beats = (p: PitProject, i: number): Beat[] => [
    {
      id: p.id,
      project: p.id,
      html: `
      ${nth(chapters.length + i)}
      <h3${i === 0 ? ` id="pit-lane-title"` : ""} class="title project" data-name>${esc(p.title)}</h3>
      <div class="named"><p class="kind">${esc(join(p.kind, p.year, p.note))}</p>${opens(`${p.id}-details`, lap.details)}</div>`,
    },
    {
      project: p.id,
      why: (lap.car.whyPit as Record<string, Why>)[p.id],
      html: `
      <p class="which" data-name>${esc(p.title)}</p>
      <p class="lede">${esc(p.short)}</p>
      <p class="actions">${p.tryIt ? opens("try", checkerCopy.title, "pill primary") : ""}${opens(`${p.id}-details`, lap.details)}</p>
      <p class="links">${links(p)}</p>`,
    },
  ];
  const details = (p: PitProject, i: number) =>
    explained(
      { ...p, name: p.title, kind: join(p.kind, p.year, p.note), lede: p.summary, recorded: pitRecorded, links: links(p) },
      `
      <figure>${pitStill(i)}<figcaption>${esc(p.shows)}</figcaption></figure>`
    );
  return stop("pit-lane", pit.flatMap(beats), checkerSheet() + pit.map(details).join(""));
}

/** The paddock: a job at a time while the car comes apart, how they work, with the degree, and the skills on the
    open car. */
function paddock() {
  const job = (r: Role, i: number): Beat => ({
    id: i === 0 ? "experience" : undefined,
    html: `${i === 0 ? `
      <h2 id="experience-title" class="visually-hidden">${esc(labels.experience)}</h2>` : ""}
      <h3 class="title">${esc(r.title)}, ${esc(r.organization)}</h3>
      <p class="meta">${esc(join(r.period, r.place))}</p>${r.figure ? `
      <p class="figure"><strong>${esc(r.figure.value)}</strong> ${esc(r.figure.of)}</p>` : ""}
      <p class="lede">${esc(r.points[r.headline])}</p>${i === 0 ? `
      <p class="actions">${opens("history", lap.history)}</p>` : ""}`,
  });
  const history = sheet(
    "history",
    lap.history,
    `
      <ol class="stints">${roles
        .map(
          (r) => `
        <li>
          <h3>${esc(r.title)}, ${esc(r.organization)}</h3>
          <p class="meta">${esc(join(r.period, r.place))}${r.about ? `. ${esc(r.about)}.` : ""}</p>
          <ul class="points">${r.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
        </li>`
        )
        .join("")}
        <li>
          <h3>${esc(education.degree)}</h3>
          <p class="meta">${esc(join(education.school, education.place, education.date))}</p>
          <p>${esc(labels.coursework)} ${esc(education.coursework)}</p>
        </li>
      </ol>
      <h3 class="subtitle">${esc(labels.builtAtWork)}</h3>
      <ul class="stints">${atWork.map((p) => `
        <li>${entry(p).replace(/<(\/?)h3>/g, "<$1h4>")}
        </li>`).join("")}
      </ul>`,
    " wide"
  );
  const more = sheet("interests", lap.moreAbout, `
      <p>${esc(about.interests)}</p>
      <h3 class="subtitle">${esc(labels.howIWork)}</h3>
      <ul class="approach">${about.approach.map((a) => `<li>${esc(a.point)} <span class="from">${esc(labels.from)} ${esc(a.from)}.</span></li>`).join("")}</ul>
      <p>${esc(labels.alsoUsed)} ${about.alsoUsed.map(esc).join(", ")}.</p>`);
  return stop(
    "paddock",
    [
      ...roles.map(job),
      {
        id: "about",
        html: `
      <h2 id="paddock-title" class="title">${esc(labels.howIWork)}</h2>
      <ul class="approach">${about.approach.map((a) => `<li>${esc(a.short)}</li>`).join("")}</ul>
      <p class="meta">${esc(join(education.degree, education.school, education.date))}</p>
      <p class="actions">${opens("interests", lap.moreAbout)}</p>`,
      },
      {
        lines: lap.car.skills.length,
        html: `
      <h3 class="title">${esc(labels.skills)}</h3>
      <dl class="skills">${lap.car.skills.map((s) => `<div data-part="${s.part}"><dt>${esc(s.name)}<span class="job">, ${esc(s.job)}</span></dt><dd>${s.items.map(esc).join(", ")}</dd></div>`).join("")}</dl>`,
      },
    ],
    `${history}${more}`,
    "experience-title paddock-title"
  );
}

function finish() {
  return stop("contact", [
    {
      html: `
      <h2 id="contact-title" class="which">${esc(labels.contact)}</h2>
      <p class="title contact-line">${esc(site.availability)}</p>
      <p class="contact-email"><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
      <p class="links">${link(labels.linkedin, site.linkedin)}${link(labels.github, site.github)}<a class="text-link" href="${esc(site.resume)}" download>${esc(labels.resumePdf)}</a></p>
      <p class="actions"><a class="pill" href="#grid">${esc(lap.again)}</a></p>
      <p class="credit">${esc(lap.car.label)} <a href="${esc(lap.car.source)}">${esc(lap.car.title)}</a> ${esc(lap.car.by)} <a href="${esc(lap.car.licenceUrl)}">${esc(lap.car.licence)}</a>, ${esc(lap.car.changed)}</p>`,
    },
  ]);
}

/** The name over the strip's bars of the lap's projects, and of the experience. */
function group(id: StopId): string {
  const a = lap.acts.find((a) => a.at === id);
  return a ? `<span class="map-group" style="--stops:${a.stops}" aria-hidden="true">${esc(a.label)}</span>` : "";
}

export function renderLapBody() {
  return `<header class="hud" data-hud>
  <a class="skip" href="basic.html">${esc(lap.skip)}</a>
  <a class="wordmark" href="#grid">${esc(site.name)}</a>
  ${lap.acts.map((a) => `<p class="act" data-act="${a.at}" aria-hidden="true">${esc(a.label)}</p>`).join("")}
  <button type="button" class="hud-link sound-toggle" data-sound aria-pressed="false"><span class="sound-label">${esc(lap.sound.toggle)}</span></button>
  <a class="hud-link basic-link" href="basic.html">${esc(lap.basic)}</a>
  <a class="hud-link email" href="mailto:${esc(site.email)}">${esc(lap.emailMe)}</a>
  <div class="loader" data-loader role="progressbar" aria-label="${esc(lap.loading)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="loader-bar"></span><span class="loader-value" aria-hidden="true">0%</span></div>
  <div class="entry" data-entry role="group" aria-label="${esc(lap.sound.group)}" hidden><button type="button" class="pill" data-enter="on">${esc(lap.sound.on)}</button><button type="button" class="pill" data-enter="off">${esc(lap.sound.off)}</button></div>
  <div role="status"><div class="slow" data-slow hidden><p>${esc(lap.slow.note)}</p><a href="basic.html">${esc(lap.slow.basic)}</a><button type="button" data-stay>${esc(lap.slow.stay)}</button></div></div>
</header>
<div class="intro" aria-hidden="true"><div class="intro-run"><div class="intro-sheet"><span class="revs" data-revs></span><p class="intro-name">${esc(site.name)}</p><p class="intro-role">${esc(site.role)}<br>${esc(site.city)}, ${esc(site.region)}</p></div></div></div>
<nav class="map" aria-label="${esc(lap.map)}">
  <ol>${lap.stops.map((s, i) => `<li>${group(s.id)}<a href="#${s.id}" data-stop-link="${i}"><span class="map-label">${esc(s.label)}</span></a></li>`).join("")}</ol>
  <p class="speed" aria-hidden="true"><span class="speed-value" data-speed-value>0</span> <span class="speed-unit">${esc(lap.kmh)}</span></p>
</nav>
<canvas id="gl" aria-hidden="true"></canvas>
<script type="application/json" id="lap-sizes">${inlineJson(assetSizes_)}</script>
<div class="veil" data-veil aria-hidden="true"></div>
<main id="track">${grid()}${chapters.map(tool).join("")}${pitLane()}${paddock()}${finish()}
</main>`;
}

export const renderLapHead = () => renderHead().replace('<meta name="theme-color" content="#000000">', '<meta name="theme-color" content="#000000">');
