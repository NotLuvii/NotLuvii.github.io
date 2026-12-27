import { about, atWork, chapters, checkerCopy, counter, details, education, footer, greeting, labels, lap, more, pit, pitRecorded, roles, site, thread, type Chapter, type CheckKind, type PitProject, type Project } from "./content";

/** Escape text for HTML. */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Escape text, and mark each percentage so it can count up as it scrolls in (it reads as is without motion). */
const figs = (s: string) => esc(s).replace(/(\d+)%/g, '<span class="figure" data-to="$1">$1%</span>');

const ext = (href: string) => /^https?:/.test(href);
export const link = (label: string, href: string, cls = "text-link") =>
  `<a class="${cls}" href="${esc(href)}"${ext(href) ? ' target="_blank" rel="noopener"' : ""}>${esc(label)}${
    ext(href) ? `<span class="visually-hidden"> ${esc(labels.newTab)}</span><span class="arrow" aria-hidden="true">↗</span>` : ""
  }</a>`;

function opening() {
  // Every phrase sits, hidden, in the same grid cell, so the headline keeps the height of the longest
  // one while the greeting cycles (generated content: no extra text for search or screen readers).
  const ghosts = greeting.phrases.map((p) => `<span class="cycle-ghost" aria-hidden="true" data-w="${esc(p)}"></span>`).join("");
  return `
<section class="opening" id="top" aria-labelledby="title">
  <div class="opening-copy">
    <p class="eyebrow">${esc(site.name)} · ${esc(site.role)} · ${esc(site.city)}, ${esc(site.regionShort)}</p>
    <h1 id="title" class="display greeting" aria-label="${esc(greeting.label)}">${esc(greeting.lead)} <span class="cycle">${ghosts}<span class="cycle-now" data-cycle>${esc(greeting.phrases[0])}</span></span></h1>
    <p class="lede">${esc(site.lede)}</p>
    <p class="opening-links">
      <a class="pill primary" href="#work">${esc(labels.seeWork)}</a>
      <a class="pill" href="${esc(site.resume)}" download>${esc(labels.resume)} <span class="pill-note">${esc(labels.pdf)}</span></a>
    </p>
  </div>
  <p class="scroll-hint" aria-hidden="true">${esc(labels.scroll)}</p>
</section>`;
}

/** What a project is for, in full. */
export const aboutProject = (id: string) => details[id].about.map((p) => `<p>${esc(p)}</p>`).join("");
/** How it works, a step at a time, under headings of the given level. */
export const stepsOf = (id: string, level: 3 | 4) => `
      <h${level} class="deep-title">${esc(lap.steps)}</h${level}>
      <ol class="steps">${details[id].steps.map((s) => `<li><h${level + 1}>${esc(s.title)}</h${level + 1}><p>${esc(s.text)}</p></li>`).join("")}</ol>`;
/** How it was checked, what it can't do (`first`: its main limitation, where that isn't said beside it) and what it is built with. */
export function notesOf(id: string, level: 3 | 4, first?: string) {
  const d = details[id];
  const limits = [...(first ? [first] : []), ...d.limits];
  const note = (title: string, body: string, cls = "") => `<div class="note${cls}"><h${level} class="deep-title">${esc(title)}</h${level}>${body}</div>`;
  return `
      <div class="notes">${d.checked ? note(lap.checked, `<p>${esc(d.checked)}</p>`) : ""}${limits.length ? note(limits.length > 1 ? lap.alsoLimits : labels.knownLimitation, limits.length > 1 ? `<ul class="points">${limits.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : `<p>${esc(limits[0])}</p>`, " limits") : ""}${note(lap.built, `<p>${esc(d.built.join(", "))}</p>`)}</div>`;
}
/** The same on the basic page: closed until it is asked for, and open to a page search. */
const deep = (id: string, level: 3 | 4) => `
  <details class="deep">
    <summary>${esc(lap.details)}</summary>
    <div class="deep-body">${aboutProject(id)}${stepsOf(id, level)}${notesOf(id, level)}
    </div>
  </details>`;

/** Each sequence's still sizes, from its manifest (set by the build before rendering). */
export type StillSizes = Record<string, [number, number][]>;
let stillSizes: StillSizes = {};
export const setStillSizes = (s: StillSizes) => {
  stillSizes = s;
};
/** The vehicle counter's final totals, from its manifest (set by the build before rendering). */
export type Totals = { car: number; bus: number; truck: number };
let totals_: Totals | null = null;
export const setTotals = (t: Totals | null) => {
  totals_ = t;
};
export const getTotals = () => totals_;

/** The counter's final totals as text (spec 6.6): real words and figures, never rewritten by script. */
export function totals() {
  const t = totals_;
  return t
    ? `
      <div class="totals-block"><p class="totals-caption">${esc(counter.final)}</p><dl class="totals"><div><dt>${esc(counter.car)}</dt><dd>${t.car}</dd></div><div><dt>${esc(counter.bus)}</dt><dd>${t.bus}</dd></div><div><dt>${esc(counter.truck)}</dt><dd>${t.truck}</dd></div></dl></div>`
    : "";
}

export const stillSize = (c: Chapter, i: number) => stillSizes[c.sequence]?.[i] ?? [1280, 800];

/** A pit project's picture: its moment of the one recording they share. */
export function pitStill(i: number) {
  const [w, h] = stillSizes.pit?.[i] ?? [1280, 800];
  return `<img src="sequences/pit/still-${i + 1}.webp" width="${w}" height="${h}" alt="${esc(pit[i].alt)}" loading="lazy" decoding="async">`;
}

function moments(c: Chapter) {
  return c.moments
    .map(
      (m, i) => `
      <li class="moment" data-moment="${i}">
        <img class="still" src="sequences/${c.sequence}/still-${i + 1}.webp" width="${stillSize(c, i)[0]}" height="${stillSize(c, i)[1]}" alt="${esc(m.alt)}" loading="lazy" decoding="async">
        <div class="moment-copy">
          <p class="moment-step" aria-hidden="true">${i + 1}</p>
          <h3>${esc(m.title)}</h3>
          <p>${esc(m.text)}</p>
        </div>
      </li>`
    )
    .join("");
}

const KINDS = Object.keys(checkerCopy.kinds) as CheckKind[];

/** The checker's note and card, without its title: on the basic page under an h3 in its section, on the
    lap in a sheet under the sheet's h2. */
export function checkerCard() {
  const c = checkerCopy;
  const tabs = KINDS.map(
    (k, i) =>
      `<button type="button" role="tab" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ""} data-kind="${k}" data-placeholder="${esc(c.kinds[k].placeholder)}">${esc(c.kinds[k].tab)}</button>`
  ).join("\n        ");
  return `
    <p class="try-note">${esc(c.note)}</p>
    <div class="try-card" data-checker>
      <div class="segmented" role="tablist" aria-label="${esc(c.kindsLabel)}">
        ${tabs}
      </div>
      <label class="visually-hidden" for="try-input">${esc(c.inputLabel)}</label>
      <textarea id="try-input" class="try-input" rows="5" spellcheck="false" placeholder="${esc(c.kinds[KINDS[0]].placeholder)}" disabled></textarea>
      <div class="try-result" aria-live="polite">
        <p class="try-empty">${esc(c.empty)} <button type="button" class="link-button" data-sample disabled>${esc(c.sample)}</button>.</p>
      </div>
      <noscript><p class="try-empty">${esc(c.noScript)}</p></noscript>
    </div>`;
}

export function checker() {
  return `
  <section class="try" id="try" aria-labelledby="try-title">
    <h3 id="try-title" class="try-title">${esc(checkerCopy.title)}</h3>${checkerCard()}
  </section>`;
}

function chapter(c: Chapter, index: number) {
  return `
<article class="chapter" id="${c.id}" data-chapter="${c.sequence}" aria-labelledby="${c.id}-title">
  <header class="chapter-head">
    <p class="eyebrow"><span class="chapter-index" aria-hidden="true">0${index + 1}</span> ${esc(c.name)} · ${esc(c.year)}</p>
    <h2 id="${c.id}-title" class="chapter-title">${esc(c.headline)}</h2>
    <p class="chapter-lede">${esc(c.lede)}</p>
    <p class="chapter-links">${c.links.map((l) => link(l.label, l.href)).join("")}</p>
  </header>
  <div class="stage-track">
  <div class="stage" data-stage>
    <div class="device" data-device-frame>
      <div class="screen"><canvas class="sequence" data-sequence="${c.sequence}" aria-hidden="true"></canvas></div>
    </div>
    <div class="side">
      <ol class="moments">${moments(c)}</ol>
    </div>
  </div>
  </div>
  ${c.sequence === "traffic" ? totals() : ""}
  <p class="recorded">${esc(c.recorded)}${c.credit ? ` ${esc(c.credit)}` : ""}</p>
  <p class="limit"><span class="limit-label">${esc(labels.knownLimitation)}</span> ${esc(c.limitation)}</p>${deep(c.id, 3)}
</article>`;
}

function threadSection(id: string, from: string[], to: string[], line: string, kind: "chips" | "boxes") {
  const chips = from
    .map((f, i) => `<span class="thread-chip" data-i="${i}"><span class="from">${esc(f)}</span><span class="to">${esc(to[i] ?? "")}</span></span>`)
    .join("");
  return `
<section class="thread thread-${kind}" id="${id}" aria-label="${esc(line)}">
  <div class="thread-stage">
    <div class="thread-chips" aria-hidden="true">${chips}</div>
    <p class="thread-line">${esc(line)}</p>
  </div>
</section>`;
}

/** A project in few words: its name, what it was for, what it does, its links. */
export const entry = (p: Project) => `
      <h3>${esc(p.title)}</h3>
      <p class="meta">${esc([p.kind, p.year, p.note].filter(Boolean).join(", "))}</p>
      <p>${esc(p.summary)}</p>${p.links ? `
      <p class="more-links">${p.links.map((l) => link(l.label, l.href)).join("")}</p>` : ""}`;

function pitProject(p: PitProject, i: number) {
  return `
    <li class="tool" id="${p.id}">
      <figure>${pitStill(i)}<figcaption>${esc(p.shows)}</figcaption></figure>
      <div class="tool-words">${entry(p)}
        <p class="limit"><span class="limit-label">${esc(labels.knownLimitation)}</span> ${esc(p.limitation)}</p>
      </div>${deep(p.id, 4)}${p.tryIt ? checker() : ""}
    </li><!--/tool-->`;
}

function alsoBuilt() {
  return `
<section class="section" id="more" aria-labelledby="more-title">
  <span id="pit-lane"></span>
  <h2 id="more-title" class="section-title">${esc(labels.alsoBuilt)}</h2>
  <ol class="tools">${pit.map(pitProject).join("")}
  </ol>
  <p class="recorded">${esc(pitRecorded)}</p>
  <ul class="more-list">${more.map((p) => `
    <li>${entry(p)}
    </li>`).join("")}
  </ul>
</section>`;
}

function experience() {
  const role = roles
    .map(
      (r) => `
    <li class="entry">
      <p class="when">${esc(r.period)}</p>
      <div>
        <h3>${esc(r.title)}, ${esc(r.organization)}</h3>
        <p class="meta">${esc([r.about, r.place].filter(Boolean).join(" · "))}</p>
        <ul class="points">${r.points.map((p) => `<li>${figs(p)}</li>`).join("")}</ul>
      </div>
    </li>`
    )
    .join("");
  return `
<section class="section" id="experience" aria-labelledby="experience-title">
  <span id="paddock"></span>
  <h2 id="experience-title" class="section-title">${esc(labels.experience)}</h2>
  <ol class="entries">${role}
    <li class="entry">
      <p class="when">${esc(education.date)}</p>
      <div>
        <h3>${esc(education.degree)}</h3>
        <p class="meta">${esc(education.school)} · ${esc(education.place)}</p>
        <p class="coursework">${esc(labels.coursework)} ${esc(education.coursework)}</p>
      </div>
    </li>
  </ol>
  <h3 class="small-title at-work">${esc(labels.builtAtWork)}</h3>
  <ul class="more-list">${atWork.map((p) => `
    <li>${entry(p).replace(/<(\/?)h3>/g, "<$1h4>")}
    </li>`).join("")}
  </ul>
</section>`;
}

function aboutSection() {
  return `
<section class="section" id="about" aria-labelledby="about-title">
  <h2 id="about-title" class="section-title">${esc(labels.about)}</h2>
  <div class="about-grid">
    <div>
      <p class="about-text">${esc(about.interests)}</p>
      <h3 class="small-title">${esc(labels.howIWork)}</h3>
      <ul class="approach">${about.approach.map((a) => `<li>${esc(a.point)} <span class="from">${esc(labels.from)} ${esc(a.from)}.</span></li>`).join("")}</ul>
    </div>
    <div>
      <h3 class="small-title">${esc(labels.skills)}</h3>
      <dl class="skills">${about.skills.map((g) => `<div><dt>${esc(g.group)}</dt><dd>${g.items.map(esc).join(", ")}</dd></div>`).join("")}</dl>
      <p class="also-used">${esc(labels.alsoUsed)} ${about.alsoUsed.map(esc).join(", ")}.</p>
    </div>
  </div>
</section>`;
}

function contact() {
  return `
<section class="contact" id="contact" aria-labelledby="contact-title">
  <h2 id="contact-title" class="visually-hidden">${esc(labels.contact)}</h2>
  <p class="contact-line">${esc(site.availability)}</p>
  <p class="contact-email"><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></p>
  <p class="contact-actions">
    <a class="pill primary" href="mailto:${esc(site.email)}">${esc(labels.writeEmail)}</a>
    <button type="button" class="pill" data-copy="${esc(site.email)}" hidden>${esc(labels.copyEmail)}</button>
  </p>
  <p class="copy-status" role="status" data-copy-status></p>
  <p class="contact-links">${link(labels.linkedin, site.linkedin)}${link(labels.github, site.github)}<a class="text-link" href="${esc(site.resume)}" download>${esc(labels.resumePdf)}</a></p>
</section>`;
}

/** "3D version": on phones the bar shows only the first word; the rest stays for screen readers. */
function version3dLabel() {
  const [first, ...rest] = lap.version3d.split(" ");
  return `${esc(first)}<span class="version3d-more"> ${esc(rest.join(" "))}</span>`;
}

export function renderBody() {
  return `
<a class="skip" href="#work">${esc(labels.skipToWork)}</a>
<header class="bar" data-bar>
  <div class="bar-inner">
    <a class="wordmark" href="#top">${esc(site.name)}</a>
    <nav aria-label="${esc(labels.mainNav)}">
      <ul class="nav">
        <li><a href="#work">${esc(labels.work)}</a></li>
        <li><a href="#experience">${esc(labels.experience)}</a></li>
        <li><a href="#about">${esc(labels.about)}</a></li>
        <li><a href="#contact">${esc(labels.contact)}</a></li>
      </ul>
    </nav>
    <button class="motion-toggle" type="button" data-motion-toggle hidden><span class="motion-toggle-icon" aria-hidden="true"></span><span class="visually-hidden" data-motion-label>${esc(labels.pauseMotion)}</span></button>
    <a class="pill small" href="./" data-version3d hidden>${version3dLabel()}</a>
    <a class="pill small" href="${esc(site.resume)}" download>${esc(labels.resume)}</a>
  </div>
</header>
<main>
  ${opening()}
  <div id="work" class="work">
    <h2 class="visually-hidden">${esc(labels.work)}</h2>
    ${chapter(chapters[0], 0)}
    ${threadSection("thread-1", thread.drivers, thread.corners, thread.toDelta, "chips")}
    ${chapter(chapters[1], 1)}
    ${threadSection("thread-2", thread.corners, ["", "", "", ""], thread.toTraffic, "boxes")}
    ${chapter(chapters[2], 2)}
  </div>
  ${alsoBuilt()}
  ${experience()}
  ${aboutSection()}
  ${contact()}
</main>
<footer class="foot">
  <p>${esc(footer)}</p>
  <a class="text-link" href="#top">${esc(labels.backToTop)}</a>
</footer>`;
}

export function renderHead() {
  return `
<title>${esc(site.name)}: ${esc(site.title.replace(/\.$/, ""))}</title>
<meta name="description" content="${esc(site.description)}">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#000000">
<link rel="icon" href="favicon.ico" sizes="32x32">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="canonical" href="${esc(site.url)}/">
<meta property="og:title" content="${esc(site.name)}: ${esc(site.title)}">
<meta property="og:description" content="${esc(site.description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(site.url)}/">
<meta property="og:image" content="${esc(site.url)}/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(site.shareAlt)}">
<meta name="twitter:card" content="summary_large_image">`;
}
