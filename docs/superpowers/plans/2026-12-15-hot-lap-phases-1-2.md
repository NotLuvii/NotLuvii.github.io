# Hot lap, Phases 1–2: skeleton and grey-box lap — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the site into two pages: a scroll-driven 3D lap at `/` and today's page as the basic
portfolio. Then fly a grey-box camera path through all seven chapters, ready for Luvneet's pacing
check-in.

**Architecture:** Vite builds two HTML pages from `src/content.ts` at build time: `index.html` (the lap)
and `basic.html` (today's page). An inline gate in the lap's head sends reduced-motion, no-WebGL2 and
no-float-target visitors to `basic.html`, keeping the hash. On the lap, a fixed Three.js canvas sits
behind a tall native scroll track. The track is made of real sections, one per chapter, holding that
chapter's text. Scroll turns into a damped 0–1 progress, and a keyframed camera samples it.

**Tech Stack:** Vite 7, TypeScript 5.9, Three.js (latest r18x, with `@types/three` at the same minor),
Vitest 3, Playwright 1.56, axe-core.

**Spec:** `docs/superpowers/specs/2026-12-15-hot-lap-3d-design.md` (read it first). Also see
`docs/reference-notes.md` (the techniques) and `docs/role-research.md` (which facts lead).

**Scope:** This plan covers Phases 1 and 2 in full, then stops at the Phase 2 check-in, which is a hard
stop. Phases 3–7 are outlined at the end. Each gets its own detailed plan once the check-in before it is
answered, because the camera path and the look will change with Luvneet's feedback.

**One change from the spec:** the basic page lives at **`/basic.html`**, not `/basic/`. Keeping it in
the same folder as `index.html` means every relative path today's page uses (`sequences/…`, the resume
PDF, `vendor/detectors.js`, the runtime frame URLs in `src/sequence.ts` and `src/motion.ts`) keeps
working unchanged. GitHub Pages also serves it at `/basic`. Everywhere the spec says `basic/`, read
`basic.html`.

## Global Constraints

- All work on branch `redesign-3d`. Never push or merge to `main`. Commit after each task; push only
  when Luvneet asks.
- Every word and number comes from `src/content.ts` or a manifest in `public/sequences/`. No new facts.
  New UI words go into `content.ts` (spec 6.7).
- Every figure is written in the HTML by the build and **never rewritten by script**. A count-up is an
  `aria-hidden` overlay on top of text that is already right (spec 6.6).
- One accent colour, `#d4ff3a`. Warm off-white text (`#efece4`) on near-black (`#050505`). One easing
  curve, `cubic-bezier(0.22, 1, 0.36, 1)`. System font stack until Phase 5 picks an OFL face.
- Damping: `damp(a, b, k, dt) = lerp(a, b, 1 − e^(−k·dt))`, with k = 2.6 for scroll progress.
- Tiers (spec 6.5): **low** = coarse pointer and min(viewport w, h) < 700, or `?q=low`: pixel-ratio cap
  1, render scale 0.75, no MSAA. **med** = default: cap 1.5. **high** = `?q=high`: cap 2.
- Flags: `?s=<keyframe index>`, `?q=low|med|high`, `?clean`, `?perf`, `?chapter=<id>`, `?force3d`.
  `?force3d` skips only the WebGL2 and float-target checks, **never reduced motion**.
- The gate sends a visitor to `basic.html` + the same hash when `prefers-reduced-motion: reduce`, when
  there is no WebGL2, or when neither `EXT_color_buffer_float` nor `EXT_color_buffer_half_float` exists.
  Without JavaScript, `<noscript><meta http-equiv="refresh" content="0; url=basic.html"></noscript>`
  does the same.
- Initial JavaScript (the lap's entry chunk plus its static imports, gzipped) stays under 300 KB
  (307,200 bytes). GSAP is never imported by the lap.
- No F1 marks, team liveries, real circuit layouts or broadcast graphics. The circuit is original.
- Ask first before paid services, sending email, or publishing anything, including a Netlify preview.
- Local browser tests: Chrome isn't installed. Run `npx playwright install chromium` once, or set
  `PW_CHROMIUM_PATH` (read by `playwright.config.ts`).

## Review Focus

1. **The phone address bar shows or hides mid-scroll** (`innerHeight` changes by ~60–100 px). The
   chapter must not change and the camera must not jump. → Task 7 pins it.
2. **Someone opens a deep link** (`/#vehicle-counter`, a shared link, an old address the 404 page
   redirects). They land on that chapter with the camera already there, with no fly-in from the grid.
   → Task 7.
3. **A hard fling, End or Home.** Progress lands exactly on 1 or 0, nothing goes NaN, and the speed
   readout stays within 0–360. → Tasks 7 and 12.
4. **Keyboard-only use.** Tabbing from the top reaches every link and button in reading order. Each
   focused control is on screen and not covered by the HUD or the track map. → Task 6.
5. **The WebGL context is lost** (a phone backgrounds the tab, the GPU resets). The text stays readable,
   no uncaught error appears, and rendering resumes on restore. → Task 7.

## File structure

| File | Responsibility |
|---|---|
| `basic.html` (moved from `index.html`) | Today's page, unchanged apart from placeholders and the "3D version" link |
| `index.html` (new) | The lap page shell: placeholders, gate, noscript redirect, entry script |
| `vite.config.ts` | Two inputs; one plugin fills both pages' placeholders; build data from manifests |
| `src/render.ts` | Basic page HTML (exports `esc`, `link`, `checker` for reuse; build data setters) |
| `src/mount-checker.ts` | Mounts the scam checker once its rules have loaded (both pages) |
| `src/reveal.ts`, `src/styles/story.css` | Basic page count-up moved to an overlay |
| `src/content.ts` | Adds `lap` labels; F1 entry rewritten |
| `src/lap/chapters.ts` | The seven stops, their spans (viewport heights), progress ↔ chapter maths |
| `src/lap/flags.ts` | URL flags |
| `src/lap/tier.ts` | Quality tier choice and per-tier settings |
| `src/lap/gate.ts` | The inline gate script (a string) |
| `src/lap/render.ts` | Lap page HTML from content |
| `src/lap/lap.css` | Lap page styles |
| `src/lap/progress.ts` | Damping, scroll → progress, velocity |
| `src/lap/keyframes.ts` | Generic keyframe path sampler |
| `src/lap/stage.ts` | Renderer, scene, camera, resize, context loss |
| `src/lap/main.ts` | Boot, frame loop, flags, debug handle |
| `src/lap/circuit.ts` | The circuit spline and racing line (Phase 2) |
| `src/lap/landmarks.ts` | Where each chapter's landmark stands (Phase 2) |
| `src/lap/world/greybox.ts` | Grey-box geometry (Phase 2) |
| `src/lap/path.ts` | The authored camera keyframes (Phase 2) |
| `src/lap/hud.ts` | Counter text, track map path, speed readout (Phase 2) |
| `tools/budget.mjs` | Initial-JS budget check |
| `tools/lap-tour.mjs` | Pacing preview: stills per chapter and a scroll-through video |
| `e2e/helpers.ts` | `axe(page)` shared by both suites |
| `e2e/lap.spec.ts` | Browser tests for the lap |

---

# Phase 1 — Skeleton

### Task 1: Today's page moves to `basic.html`

**Files:**
- Move: `index.html` → `basic.html`
- Create: `index.html` (lap shell; temporary empty lap body until Task 6)
- Modify: `vite.config.ts`, `public/404.html` (nothing to change in its map; verify only), `e2e/story.spec.ts`

**Interfaces:**
- Produces: placeholders `<!--basic-head-->`, `<!--basic-body-->` in `basic.html` and `<!--lap-head-->`,
  `<!--lap-body-->` in `index.html`. The plugin replaces all four on whichever page holds them.
  `build.rollupOptions.input = { main: "index.html", basic: "basic.html" }`.

- [ ] **Step 1: Baseline.** Run `npm ci`, `npm test`, `npm run build`, and `npm run test:e2e` (install
  the browser first, see Global Constraints). Expected: all green. Stop and report if not.
- [ ] **Step 2: Point the browser suite at the basic page.** In `e2e/story.spec.ts`, add
  `const BASIC = "/basic.html";` and replace every `page.goto("/"` with `page.goto(BASIC` and
  `` page.goto(`/#${id}` `` with `` page.goto(`${BASIC}#${id}`) ``. In the old-addresses tests, change the
  URL expectation to `` new RegExp(`:4174/(basic\\.html)?${to}$`) ``: the 404 page sends people to `/`,
  and the gate may pass them on to the basic page. Leave `/no-such-page` as it is.
- [ ] **Step 3: Run `npm run test:e2e`.** Expected: FAIL (`/basic.html` doesn't exist).
- [ ] **Step 4: Move and wire.** `git mv index.html basic.html`, then swap its placeholders for the
  `basic-` ones. Create `index.html` with `<!--lap-head-->` / `<!--lap-body-->`, `<html lang="en">`, the
  viewport meta, and `<script type="module" src="/src/lap/main.ts">`. Create a `src/lap/main.ts` that
  does nothing yet. In `vite.config.ts`, add the two inputs, and make the handler replace the basic
  placeholders with `renderHead()` / `renderBody()` and the lap placeholders with `""` for now.
- [ ] **Step 5: Run `npm run build && npm run test:e2e`.** Expected: the story suite passes against
  `/basic.html`.
- [ ] **Step 6: Commit** — `git commit -m "Move today's page to basic.html; index.html becomes the lap shell"`

### Task 2: Figures stay true in the text

The basic page currently overwrites "75%" and "50%" with "0%" until they count up (`src/reveal.ts`, the
`timeline()` figures loop). The vehicle counter's totals are written as "0" in the HTML.

**Files:**
- Modify: `src/reveal.ts`, `src/styles/story.css`, `src/render.ts`, `vite.config.ts`, `tests/render.test.ts`, `e2e/story.spec.ts`

**Interfaces:**
- Produces: `setTotals(t: { car: number; bus: number; truck: number } | null): void` in `src/render.ts`.
  `vite.config.ts` calls it with `public/sequences/traffic/manifest.json` → `result.final`, which is
  `{ car: 32, bus: 3, truck: 1 }`. Task 6 reuses these totals.

- [ ] **Step 1: Failing unit test** in `tests/render.test.ts`:

```ts
it("writes the vehicle counter's totals from its manifest, not zeros", () => {
  setTotals({ car: 32, bus: 3, truck: 1 });
  const b = renderBody();
  expect(b).toContain("<dd data-car>32</dd>");
  expect(b).toContain("<dd data-bus>3</dd>");
  expect(b).toContain("<dd data-truck>1</dd>");
});
```

- [ ] **Step 2: Rewrite the e2e figures test** ("the experience line draws down…"). Before the line
  reaches a figure, `.figure` text is already `data-to + "%"`, and its overlay
  `.figure-count` (aria-hidden) shows `"0%"`. After it arrives, `.figure` text is unchanged and the
  overlay is gone or empty. In every state, `.figure` textContent equals `${dataset.to}%`.
- [ ] **Step 3: Run both.** Expected: both FAIL.
- [ ] **Step 4: Implement.**
  - `render.ts`: `setTotals` fills the three `dd` values (fall back to the current markup when null).
  - `reveal.ts`: `timeline()` no longer writes `f.textContent`. On start, for each `.figure`, it
    appends `<span class="figure-count" aria-hidden="true">` and writes `countTo(to, t) + "%"` there.
    The figure gets class `counting` while 0 ≤ t < 1.
  - `story.css`: `.figure` is `position: relative`. `.figure.counting` makes its own text transparent,
    and `.figure-count` sits absolutely on top of it in the same font. `motion.ts`'s frame-by-frame
    traffic readout stays as it is, because it reports the recording's current frame.
- [ ] **Step 5: Run `npm test && npm run build && npm run test:e2e`.** Expected: PASS.
- [ ] **Step 6: Commit** — `"Figures stay true in the page text; the count-up is an overlay"`

### Task 3: New words in content.ts, and the F1 entry

**Files:**
- Modify: `src/content.ts`, `tests/content.test.ts`

**Interfaces:**
- Produces: `export const lap` in `content.ts`:

```ts
export const lap = {
  stops: [
    { id: "grid", label: "Grid" },
    { id: "scam-detection", label: "Sector 1" },
    { id: "resume-analyzer", label: "Sector 2" },
    { id: "vehicle-counter", label: "Sector 3" },
    { id: "pit-lane", label: "Pit lane" },
    { id: "paddock", label: "Paddock" },
    { id: "contact", label: "Finish" },
  ],
  limits: "Track limits",
  again: "Another lap",
  basic: "Basic portfolio",
  emailMe: "Email me",
  skip: "Skip to the basic portfolio",
  speed: "Your scroll speed",
  map: "The lap",
  version3d: "3D version",
} as const;
```

- [ ] **Step 1: Failing tests** in `tests/content.test.ts`:

```ts
it("the lap's stops are the three chapters in order, between the grid and the finish", () => {
  expect(lap.stops.map((s) => s.id)).toEqual(["grid", ...chapters.map((c) => c.id), "pit-lane", "paddock", "contact"]);
});

it("the F1 project is public: its entry links the repo and the live site", () => {
  const f1 = more.find((p) => p.title === "F1 Driver Performance Indicator")!;
  expect(f1.year).toBe("2026");
  expect(f1.note).toBeUndefined();
  expect(f1.summary).toBe("Puts any Formula 1 driver in any F1 car on any circuit and simulates the race thousands of times, with ratings learned from 1,155 Grands Prix (1950 to Singapore 2026). The simulator also runs in the browser, with a race replay.");
  expect(f1.links).toEqual([
    { label: "Code on GitHub", href: "https://github.com/NotLuvii/F1-Driver-Performance-Indicator" },
    { label: "Live site", href: "https://notluvii.github.io/F1-Driver-Performance-Indicator/" },
  ]);
  expect(about.interests).toContain("an F1 race simulator");
  expect(about.interests).not.toContain("lap-time predictor");
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Add `lap`, and rewrite the F1 entry and that phrase in `about.interests`
  exactly as in the test. The link labels follow the site's existing "Code on GitHub" style. The
  approved draft said "GitHub", so mention this in the Phase 1 preview.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** — `"Lap labels in content; the F1 project is public and linked"`

### Task 4: Chapters, flags and tiers

**Files:**
- Create: `src/lap/chapters.ts`, `src/lap/flags.ts`, `src/lap/tier.ts`
- Test: `tests/lap-chapters.test.ts`, `tests/lap-flags.test.ts`

**Interfaces:**
- Produces:
  - `chapters.ts`: `SPANS: Record<StopId, number>` in viewport heights, starting at
    `{ grid: 3, "scam-detection": 5, "resume-analyzer": 4, "vehicle-counter": 4, "pit-lane": 5, paddock: 4, contact: 2 }`
    (Phase 2 retunes these). `type StopId = (typeof lap.stops)[number]["id"]`.
    `TOTAL_SPAN: number`. `chapterStart(i: number): number` is chapter i's start in 0–1 progress.
    `globalT(i: number, local: number): number`. `chapterAt(t: number): { index: number; local: number }`.
    `tFromScroll(scrollY: number, vh: number): number`. Progress t = clamp(scrollY / ((TOTAL_SPAN − 1) · vh)),
    and chapter i starts at `cum_i / (TOTAL_SPAN − 1)`. This makes each section's top line up exactly
    with its chapter start when section i is `SPANS[i]` viewports tall.
  - `flags.ts`: `type Flags = { s?: number; q?: Tier; clean: boolean; perf: boolean; chapter?: StopId; force3d: boolean }`
    and `parseFlags(search: string): Flags`. Unknown or invalid values are ignored.
  - `tier.ts`: `type Tier = "low" | "med" | "high"`.
    `TIERS: Record<Tier, { maxDpr: number; renderScale: number; msaa: boolean }>` =
    low `{1, 0.75, false}`, med `{1.5, 1, true}`, high `{2, 1, true}`.
    `chooseTier(flags: Flags, env: { coarse: boolean; minDim: number }): Tier`.

- [ ] **Step 1: Failing tests.**
  - `chapterStart(0) === 0`.
  - The section top of stop i (`cum_i · vh`) gives `tFromScroll(cum_i · vh, vh) === chapterStart(i)`
    for every i at vh = 900 and vh = 640.
  - `chapterAt(chapterStart(i)).index === i` and `.local === 0`.
  - `chapterAt(1)` is `{ index: 6, local: 1 }`.
  - `globalT(i, 0.5)` lies strictly between `chapterStart(i)` and `chapterStart(i + 1)`.
  - `tFromScroll(-50, 900) === 0` and `tFromScroll(1e9, 900) === 1`.
  - `parseFlags("?q=low&clean&s=12&chapter=paddock&force3d")` deep-equals
    `{ q: "low", clean: true, perf: false, s: 12, chapter: "paddock", force3d: true }`.
  - `parseFlags("?q=ultra&chapter=nope&s=x")` has no `q`, `chapter` or `s`.
  - `chooseTier({…none}, { coarse: true, minDim: 412 }) === "low"`.
  - `chooseTier({…none}, { coarse: false, minDim: 900 }) === "med"`.
  - `chooseTier({ q: "high" }, { coarse: true, minDim: 412 }) === "high"`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** the three modules. They are pure, with no DOM and no Three.js.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** — `"Lap chapters, URL flags and quality tiers"`

### Task 5: The gate

**Files:**
- Create: `src/lap/gate.ts`
- Modify: `index.html` (gate goes right after the viewport meta), `vite.config.ts` (injects it), `src/main.ts` (basic page shows "3D version"), `src/render.ts` (renders the hidden link)
- Test: `tests/lap-gate.test.ts`, `e2e/lap.spec.ts` (new)

**Interfaces:**
- Produces: `GATE: string`. This is ES5 source with no imports, run inline as a classic script. It
  reads `matchMedia`, `document`, `location` and `URLSearchParams`, and calls
  `location.replace("basic.html" + location.hash)` when the gate fails. The plugin writes
  `<script>${GATE}</script><noscript><meta http-equiv="refresh" content="0; url=basic.html"></noscript>`
  into `<!--lap-head-->`.

- [ ] **Step 1: Failing unit tests.** Run the string with fakes:
  `new Function("matchMedia", "document", "location", "URLSearchParams", GATE)(…)`. The fake `location`
  has `search`, `hash`, and a spy `replace`. The fake canvas `getContext("webgl2")` returns null or an
  object whose `getExtension(name)` answers from a set.
  - reduced motion → `replace("basic.html#paddock")` when hash is `#paddock`
  - reduced motion with `?force3d` → still replaces
  - no WebGL2 → replaces; no WebGL2 with `?force3d` → doesn't
  - WebGL2 with only `EXT_color_buffer_half_float` → doesn't replace
  - WebGL2 with neither float extension → replaces
  - a fake `getContext` that throws → replaces
- [ ] **Step 2: Failing browser tests** in `e2e/lap.spec.ts`:
  - context `reducedMotion: "reduce"`, goto `/#resume-analyzer` → URL ends with `/basic.html#resume-analyzer`
  - context `javaScriptEnabled: false`, goto `/` → URL ends with `/basic.html`, and the page shows
    `site.email`
  - on `/basic.html` without reduced motion, the "3D version" link is visible and its `href` is `./`;
    with reduced motion it is hidden
- [ ] **Step 3: Run both suites.** Expected: FAIL.
- [ ] **Step 4: Implement** `GATE`, the injection, and the basic page link. Render it hidden in the bar;
  `src/main.ts` shows it when motion is allowed and `getContext("webgl2")` succeeds.
- [ ] **Step 5: Run `npm test && npm run build && npm run test:e2e`.** Expected: PASS.
- [ ] **Step 6: Commit** — `"Gate: reduced motion, no WebGL2 or no float targets go to the basic page"`

### Task 6: The lap page's HTML, from content

**Files:**
- Create: `src/lap/render.ts`, `src/lap/lap.css`, `src/mount-checker.ts`, `e2e/helpers.ts`
- Modify: `src/render.ts` (export `link`, `checker`), `src/main.ts` (use `mount-checker`), `vite.config.ts` (lap placeholders → `renderLapHead()` / `renderLapBody()`), `index.html` (stylesheet), `e2e/story.spec.ts` (import `axe` from helpers)
- Test: `tests/lap-render.test.ts`, `e2e/lap.spec.ts`

**Interfaces:**
- Consumes: `lap`, `site`, `greeting`, `chapters`, `thread`, `more`, `roles`, `education`, and `about`
  from content. `SPANS` from Task 4. `esc`, `link`, `checker` and the totals from Task 2.
- Produces: `renderLapHead(): string` and `renderLapBody(): string`. Contract with later tasks:
  - `<a class="skip" href="basic.html">` is the first focusable element.
  - `<header class="hud">` holds:
    - `a.wordmark[href="#grid"]`
    - `p.counter[data-counter]` (initial text `Grid · 1 / 7`)
    - `span.speed[data-speed][aria-hidden=true]`
    - `a.basic-link[href="basic.html"]`
    - `a.email[href="mailto:…"]`
  - `<nav class="map" aria-label="The lap">` holds an `<svg data-map aria-hidden="true">` and an `<ol>`
    of seven links `href="#<id>"` with the stop labels.
  - `<canvas id="gl" aria-hidden="true">` comes before `<main id="track">`.
  - `<main>` has one `<section class="stop" id="<id>" data-stop="<i>" style="--span:<n>">` per stop,
    in order. Inside each, `<div class="panel">` holds the text.
  - The grid holds the only `h1`. It is `greeting.lead + " " + greeting.phrases[0]` with
    `aria-label=greeting.label`.
  - The tool sectors hold:
    - eyebrow `Sector n · name · year`
    - `h2` headline
    - lede
    - the moments as an `ol` of `h3` + `p`
    - `p.limit` with `span.limit-label` "Track limits" plus the limitation
    - the recorded line and the credit
    - the links
    - Sector 1 also has the checker markup.
    - Sector 3 also has `<dl class="totals">` with Cars 32, Buses 3, Trucks 1.
  - `thread.toResume` closes Sector 1 and `thread.toTraffic` closes Sector 2, each as
    `p.thread-line`.
  - The pit lane holds `<div id="more">` ("Also built", the projects in content order) and
    `<div id="experience">` (roles, then education).
  - The paddock holds `<div id="about">`: interests, then "How I work", then skills, then also used.
  - The finish holds the availability line, email, LinkedIn, GitHub, the resume, and
    `a[href="#grid"]` "Another lap".

- [ ] **Step 1: Failing unit tests** in `tests/lap-render.test.ts`:
  - Exactly one `<h1`.
  - The section ids in order equal `lap.stops.map(s => s.id)`, and each `--span` equals `SPANS[id]`.
  - **Content parity:** with tags stripped and entities kept, the body contains, word for word:
    - `site.name`, `site.lede`, `site.availability`, `site.email`
    - every chapter's `headline`, `lede`, each moment's `title` and `text`, `limitation`, `recorded`,
      and `credit` when present
    - `thread.toResume`, `thread.toTraffic`
    - every project's `title` and `summary`
    - every role's `title`, `organization` and each `point`
    - `education.degree`, `education.school`
    - `about.interests`, each approach `point`, every skill item
  - **Numbers in text:** the stripped body contains "75%", "50%", "40%" and "100 out of 100", and
    contains no `data-to` attribute.
  - The `<dl class="totals">` reads 32, 3 and 1.
  - `href="basic.html"` appears at least twice (skip link and HUD), and `mailto:${site.email}` appears.
  - Old ids `more`, `experience`, `about`, `contact`, `scam-detection` and `resume-analyzer` all exist.
- [ ] **Step 2: Failing browser tests** in `e2e/lap.spec.ts` (all at `LAP = "/?force3d"`):
  - axe passes at the top.
  - No horizontal overflow at the project's width.
  - The checker works on the lap: click Sector 1's "try a sample" and the result shows a 0–100 score,
    the same way the existing checker test checks it.
  - **Review Focus 4:** press Tab from the top, up to 80 times. Each focused element's centre must be
    inside the viewport, and `document.elementFromPoint(centre)` must be the element or inside it. The
    sequence must reach the finish's "Another lap" link.
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement.**
  - Write `renderLapBody` and `renderLapHead` (title, description, canonical and OG tags like
    `renderHead`, with `theme-color` `#050505`).
  - Write `lap.css`:
    - `.stop { min-height: calc(var(--span) * 100svh) }`
    - `.panel { position: sticky; top: … }` with a scrim behind the text
    - the HUD and map are fixed, with `pointer-events` only on their controls
    - focus ring 2px `#d4ff3a`
    - `scroll-padding-top` so focused panels clear the HUD
  - Move `whenRulesLoaded` and the mount into `src/mount-checker.ts`, exported as
    `mountCheckerWhenReady(): void`, and call it from both mains.
  - Load `vendor/detectors.js` (defer) on the lap too.
- [ ] **Step 5: Run `npm test && npm run build && npm run test:e2e`.** Expected: PASS.
- [ ] **Step 6: Commit** — `"The lap page's HTML, written from content.ts"`

### Task 7: Stage, damped progress and the frame loop

**Files:**
- Create: `src/lap/progress.ts`, `src/lap/keyframes.ts`, `src/lap/stage.ts`
- Modify: `src/lap/main.ts`, `package.json` (add `three`, dev `@types/three`)
- Test: `tests/lap-progress.test.ts`, `tests/lap-keyframes.test.ts`, `e2e/lap.spec.ts`

**Interfaces:**
- Consumes: Task 4's `tFromScroll`, `chapterAt`, `chapterStart`, `parseFlags`, `chooseTier` and
  `TIERS`. Task 6's DOM contract.
- Produces:
  - `progress.ts`:
    - `damp(a: number, b: number, k: number, dt: number): number`
    - `class Progress { target: number; value: number; velocity: number; snap(): void; step(dt: number): void }`.
      `step` uses k = 2.6 and clamps dt to at most 0.1 s. Velocity is progress per second.
    - `class Spring2 { x: number; y: number; step(tx: number, ty: number, dt: number): void }` is the
      pointer parallax (spec 6.2): critically damped, stiffness 16, integrated in 1/240 s substeps.
      `main.ts` feeds it the pointer's offset from the centre in −1…1 on fine pointers only. The
      stage turns it into at most ±1.5° of yaw and pitch on top of the pose.
  - `keyframes.ts`:
    - `type Vec3 = readonly [number, number, number]`
    - `type Keyframe = { at: number; pos: Vec3; look: Vec3; fov: number; roll?: number }`
    - `type Pose = { pos: Vec3; look: Vec3; fov: number; roll: number }`
    - `createPath(frames: Keyframe[]): (t: number) => Pose`. The parameter is the fractional keyframe
      index from piecewise-linear interpolation on `at`. Positions use centripetal Catmull-Rom; fov
      and roll use scalar Catmull-Rom on the same index. Frames must be sorted by `at` with distinct
      values.
  - `stage.ts`: `createStage(canvas: HTMLCanvasElement, tier: Tier): Stage`, where
    `Stage = { scene: THREE.Scene; render(pose: Pose): void; resize(): void; dispose(): void; lost: boolean }`.
    It caps the pixel ratio at `TIERS[tier].maxDpr` × `renderScale`. It listens for
    `webglcontextlost` (preventDefault, `lost = true`, the loop skips rendering) and
    `webglcontextrestored` (rebuilds GPU state, `lost = false`).
  - `main.ts` publishes `window.__lap = { t, target, velocity, chapter, jump(key: string | number): void }`,
    sets `document.documentElement.dataset.lap = "running"` after the first rendered frame, and adds
    `html.clean` under `?clean`. Under `?perf` it logs `performance.measure` boot timings and shows a
    small fixed fps / ms overlay. Until Task 11, the path is a 2-keyframe placeholder.
  - Boot order:
    1. flags
    2. tier
    3. stage
    4. read the hash, `?chapter` or `?s`, scroll there instantly, then `progress.snap()`
    5. start the loop

    Vertical size: section heights use `svh`. JavaScript measures the same unit from a hidden
    `100svh` probe element, never from `innerHeight`, so a URL-bar change doesn't move t.
- [ ] **Step 1: Failing unit tests.**
  - `damp(0, 1, 2.6, 0) === 0`.
  - `damp(0, 1, 2.6, 1e3) ≈ 1`.
  - Two steps of dt/2 equal one step of dt (frame-rate independence, tolerance 1e-9).
  - `Progress.step` with `target = 1` reaches > 0.99 within 2.5 simulated seconds at 60 fps, and also
    at 30 fps.
  - With `target` jumping 0 → 1, velocity stays finite.
  - `Spring2` stepped towards (1, 0) for 2 s at 60 fps never exceeds 1 (no overshoot, critically
    damped) and ends above 0.99.
  - `createPath`: the pose at each `frames[k].at` equals `frames[k].pos`/`look`/`fov` (1e-6).
  - t < first `at` clamps to the first frame, and t > last clamps to the last.
  - Sampling 1,000 evenly spaced t, no consecutive position step exceeds 5% of the path's bounding-box
    diagonal (continuity).
- [ ] **Step 2: Failing browser tests** in `e2e/lap.spec.ts`:
  - **Renders:** after `html[data-lap=running]`, read pixels from the canvas by drawing it into a 2D
    canvas, or with `preserveDrawingBuffer` in test mode via `?perf`. Use whichever the stage supports;
    write the choice into the test. The pixels are not uniform.
  - **Scroll drives progress:** scroll to Sector 2's section top. Within 2 s, `__lap.chapter === 2`
    and `|__lap.t − __lap.target| < 0.005`.
  - **Review Focus 2:** goto `/?force3d#vehicle-counter`. On the first `running` frame,
    `__lap.chapter === 3` and `|t − target| < 0.01`.
  - **Review Focus 3:** press End. Within 3 s, `__lap.t > 0.999`. Press Home, and within 3 s
    `__lap.t < 0.001`. There are no page errors.
  - **Review Focus 1:** with a 412×915 viewport, scroll to the middle of Sector 2, then resize to
    412×835. `__lap.chapter` stays 2 and `|Δtarget| < 0.01`.
  - **Review Focus 5:** call
    `getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()`. There are no page errors,
    Sector 1's heading stays visible, then `restoreContext()`, and pixels render again within 2 s.
  - `?clean` hides `.hud` and `.map` (computed `visibility: hidden`), and the text stays.
  - `?s=1` lands on the second keyframe's progress.
  - The runtime console has no errors.
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement.** `npm i three` and `npm i -D @types/three`. Import from `"three"` only;
  addons come later, per phase. The placeholder path is a dolly from `(0, 2, 10)` to `(0, 2, −200)`
  looking ahead, so the test has something to render. Add a ground grid and fog so frames aren't empty.
- [ ] **Step 5: Run `npm test && npm run build && npm run test:e2e`.** Expected: PASS.
- [ ] **Step 6: Commit** — `"Stage, damped scroll progress and the frame loop"`

### Task 8: The JavaScript budget in CI

**Files:**
- Create: `tools/budget.mjs`
- Modify: `package.json` (script `"budget": "node tools/budget.mjs"`), `.github/workflows/site.yml` (run `npm run budget` after build)
- Test: `tests/budget.test.ts`

**Interfaces:**
- Produces:
  - `initialScripts(html: string): string[]` returns the `src` of `<script type="module">` and the
    `href` of `<link rel="modulepreload">`, in order.
  - `gzipSize(buf: Buffer): number` is zlib at level 9.
  - The CLI prints each file with its gzip size and the total, exits 1 when the total exceeds 307,200
    bytes, and also exits 1 if any initial chunk contains the string `gsap`.
- [ ] **Step 1: Failing test.** For an HTML string with one module script and two modulepreload links,
  `initialScripts` returns those three paths in order. Inline and classic scripts are ignored.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** `tools/budget.mjs` (ESM, Node built-ins only).
- [ ] **Step 4: Run `npm test && npm run build && npm run budget`.** Expected: PASS. Write the printed
  total into the Phase 1 preview.
- [ ] **Step 5: Commit** — `"Check the initial-JS budget in CI"`

### Phase 1 preview (not a hard stop)

Build and serve with `npm run preview`. Send Luvneet:
- screenshots of the grid and Sector 1 at 1440×900 and at 412×915;
- the budget total and the `?perf` boot timings;
- the "Code on GitHub" label note from Task 3.

Then carry on unless he says to wait.

---

# Phase 2 — Camera path through grey-box scenes

### Task 9: The circuit and the racing line

**Files:**
- Create: `src/lap/circuit.ts`
- Test: `tests/lap-circuit.test.ts`

**Interfaces:**
- Produces:
  - `TRACK_WIDTH = 12` (metres).
  - `circuit: { length: number; at(u: number, side: number, height: number): Vec3; tangent(u: number): Vec3; curvature(u: number): number; line(u: number): number }`
    - `u` is in [0, 1) and wraps.
    - `side` is in metres from the centreline, positive to the right of travel.
    - `curvature` is signed, positive for right-hand bends.
    - `line(u)` is the racing line's lateral offset in metres.
  - `CORNERS: { u: number; name: string }[]` lists each corner's apex, the point of maximum
    |curvature| within it.
  - The shape is original. It is a closed centripetal Catmull-Rom curve with 12–20 control points,
    2.0–2.6 km long. It has:
    - a start/finish straight longer than 500 m, starting at u = 0
    - a heavy-braking turn 1
    - an esses section
    - a back straight longer than 400 m
    - a final corner onto the main straight

    The pit lane runs parallel to the main straight at side −30 m.
- [ ] **Step 1: Failing tests.**
  - The loop closes: `at(0, 0, 0)` ≈ `at(1 − 1e-6, 0, 0)` within 0.5 m.
  - `length` is in [2000, 2600].
  - The heading change across the main straight's first 500 m is under 3°.
  - For every corner, `sign(line(apex)) === sign(curvature(apex))` (the line is on the inside) and
    `|line(apex)| ≥ 0.6 · (TRACK_WIDTH/2 − 1)`.
  - 30 m before each apex, the line is on the outside or on the centreline.
  - Over 2,000 samples, `|line(u)| ≤ TRACK_WIDTH/2 − 0.5`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with `THREE.CatmullRomCurve3(points, true, "centripetal")`. Compute
  arc-length `u` with `getPointAt` and `getTangentAt`, curvature from neighbouring tangents, and the
  line from a smoothed, look-ahead-shifted curvature. The formula is the builder's choice, within the
  tests.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** — `"An original circuit and its racing line"`

### Task 10: Landmarks and the grey-box world

**Files:**
- Create: `src/lap/landmarks.ts`, `src/lap/world/greybox.ts`
- Modify: `src/lap/main.ts` (add the world to the stage)
- Test: `tests/lap-landmarks.test.ts`

**Interfaces:**
- Consumes: `circuit`, `TRACK_WIDTH`, `more` (content), `lap.stops`.
- Produces:
  - `type Landmark = { stop: StopId; kind: "gantry" | "screen" | "tower" | "bridge" | "garage" | "paddock" | "finish"; u: number; side: number; height: number; size: Vec3; label: string }`
  - `LANDMARKS: Landmark[]`:
    - grid: start gantry at u≈0.01
    - Sector 1: a screen at turn 1's braking zone
    - Sector 2: a timing tower in the esses
    - Sector 3: a camera bridge over the back straight
    - pit lane: one garage per `more` item, in content order, labelled with the project title
    - paddock: a block behind the pits
    - contact: a finish gantry at u≈0.99
  - `buildGreybox(): THREE.Group`:
    - road ribbon, kerbs as an `InstancedMesh` at each corner, grass plane
    - the racing line as a thin emissive ribbon in `#d4ff3a`, following `circuit.line`
    - one grey box per landmark at its size
    - fog and a dark sky colour
- [ ] **Step 1: Failing tests.**
  - Every tool sector has exactly one `screen`, `tower` or `bridge`.
  - The pit lane has `more.length` garages, labelled with the `more` titles in order.
  - Every landmark except gantries and bridges has `|side| > TRACK_WIDTH/2 + 1` (off the racing
    surface).
  - The landmarks' `u` values increase in stop order.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use `MeshStandardMaterial` greys only, plus the one emissive line, one
  hemisphere light and one directional light. Labels aren't in 3D yet: Phase 5 pins them.
- [ ] **Step 4: Run `npm test && npm run build && npm run test:e2e`.** Expected: PASS (the render test
  now sees the world).
- [ ] **Step 5: Commit** — `"Grey-box circuit with a landmark per chapter"`

### Task 11: The camera path

**Files:**
- Create: `src/lap/path.ts`
- Modify: `src/lap/main.ts` (use `PATH` in place of the placeholder)
- Test: `tests/lap-path.test.ts`

**Interfaces:**
- Consumes: `createPath`, `Keyframe` (Task 7), `globalT`, `chapterAt` (Task 4), `circuit`, `LANDMARKS`.
- Produces:
  - `kf(stop: StopId, local: number, o: { u: number; side?: number; height: number; lookU: number; lookSide?: number; lookHeight?: number; fov: number; roll?: number }): Keyframe`
    resolves positions through `circuit.at`.
  - `KEYFRAMES: Keyframe[]` (40–60 of them) and `PATH = createPath(KEYFRAMES)`.
  - Rides at driver-eye height (1.2–2 m) on `circuit.line`. Pulls up and out (6–25 m) to frame each
    landmark at its chapter's reading moment. Leaves the track for the pit lane and paddock and
    returns for the finish.
- [ ] **Step 1: Failing tests.**
  - `KEYFRAMES` are sorted, with distinct `at` values in [0, 1].
  - Each stop has at least 3 keyframes.
  - Over 2,000 samples, camera height above the road ≥ 1.0 m (no clipping).
  - Over 2,000 samples, the look direction turns no more than 25° per 0.005 of progress (no whip pans).
  - At `globalT(i, 0.5)` for each tool sector, the angle between the view direction and that sector's
    landmark is under 20°, and the landmark is within 60 m (each chapter's moment frames its screen).
  - Every `fov` is in [28, 70].
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the keyframes. Tune by eye with `npm run dev` and `?s=<k>`; the spans in
  `SPANS` can move too.
- [ ] **Step 4: Run `npm test && npm run build && npm run test:e2e`.** Expected: PASS.
- [ ] **Step 5: Commit** — `"Camera path through all seven chapters"`

### Task 12: Counter, track map and speed readout

**Files:**
- Create: `src/lap/hud.ts`
- Modify: `src/lap/main.ts`, `src/lap/lap.css`
- Test: `tests/lap-hud.test.ts`, `e2e/lap.spec.ts`

**Interfaces:**
- Consumes: `lap.stops`, `chapterAt`, `circuit`, `Progress.velocity`, Task 6's DOM contract.
- Produces:
  - `counterText(index: number): string`, for example `"Sector 1 · 2 / 7"` and `"Grid · 1 / 7"`.
  - `mapPath(points: [number, number][], size: number, pad: number): { d: string; project(p: [number, number]): [number, number] }`
    fits the circuit's x/z outline into a square, keeping its aspect.
  - `kmh(velocity: number): number` gives integer km/h for progress per second. It is 0 at 0, the same
    for ±v, never decreases as |v| grows, and is clamped to [0, 360]. Scale it so a steady scroll
    through one chapter in 4 s reads about 200 km/h.
  - `updateHud(state: { index: number; t: number; velocity: number }): void` writes the counter only
    when the index changes, moves the map marker, and writes the speed at most 10 times a second.
- [ ] **Step 1: Failing unit tests.**
  - `counterText(0) === "Grid · 1 / 7"` and `counterText(1) === "Sector 1 · 2 / 7"`.
  - `mapPath` puts every projected point inside `[pad, size − pad]`.
  - `kmh(0) === 0`, `kmh(-0.05) === kmh(0.05)`, `kmh(1e6) === 360`, and it is monotonic over a sweep.
- [ ] **Step 2: Failing browser test.** Scroll to Sector 2. The counter reads `"Sector 2 · 3 / 7"`, and
  the map marker's position differs from the grid's. Click the map's "Paddock" link: within 3 s
  `__lap.chapter === 5`.
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement.** The map is the circuit outline in `#efece4` at 40% opacity, with the
  marker in `#d4ff3a`. The speed readout is labelled with `lap.speed` in small caps under the number.
- [ ] **Step 5: Run `npm test && npm run build && npm run test:e2e`.** Expected: PASS.
- [ ] **Step 6: Commit** — `"Chapter counter, track map and speed readout"`

### Task 13: Pacing preview, then the check-in (hard stop)

**Files:**
- Create: `tools/lap-tour.mjs` (uses `chromium` from `@playwright/test`; honours `PW_CHROMIUM_PATH`
  or `LAP_CHANNEL=msedge`)

**Interfaces:**
- Produces: `node tools/lap-tour.mjs <baseURL> <outDir>`. It writes
  `outDir/<n>-<stop>-<start|mid>.png` (14 stills at 1440×900, `?force3d`) and `outDir/tour.webm`.
  The video is one scroll from top to bottom over 45 s, recorded with `recordVideo`.

- [ ] **Step 1: Write the tool and run it** against `npm run preview` (port 4173), into
  `test-results/lap-tour/`. Expected: 14 PNGs and one webm. Each still shows that stop's landmark.
- [ ] **Step 2: Storyboard in FigJam.** Try the Figma connector: a FigJam board with the 14 stills in
  stop order, each labelled with the stop name and its span. If Luvneet's "View" seat refuses, say so
  and skip this.
- [ ] **Step 3: Verification.** Run `npm test`, `npm run build`, `npm run budget` and
  `npm run test:e2e`, and report each result as it is.
- [ ] **Step 4: Send the preview and stop.** Send the stills, the video and the FigJam link if there
  is one, with the spans table and the current budget total. Ask how the pacing feels:
  - which chapters run too long or too short
  - where the camera should frame differently

Don't start Phase 3 until he replies.

---

# Phases 3–7: outline

Each phase gets its own detailed plan after the check-in before it. Recorded here so the order and the
deliverables are fixed now.

**Phase 3, motif and art** (plan written after the Phase 2 reply)
- The racing line as a shader: a lime core with a soft falloff and a faint pulse at chapter moments.
- The speed trace: a ring buffer of the visitor's damped scroll speed, drawn as a ribbon above the line
  with hairlines down to it. It erases when they scroll back.
- Procedural dressing: barriers, kerbs, light towers, hoardings and grandstands, instanced along the
  circuit and thinned per tier.
- Blender hero props, original models:
  - start gantry
  - screen trusses
  - timing tower
  - camera bridge
  - pit garages
  - a covered car in the paddock

  These are exported as GLB and compressed with `@gltf-transform/cli` (Meshopt geometry, KTX2
  textures). KTX2 needs KTX-Software's `toktx`/`ktx`: **ask before installing it**.
- The recordings on screens: the WebP sequences scrubbed by chapter-local progress through the existing
  manifests (desktop or phone set).
- LN Photos on hoardings and garage walls, from photos already published on his site, picked and
  **approved by Luvneet at this phase's preview**. They are copied into `public/photos/`, resized and
  credited.

**Phase 4, look** (hard stop at the end)
- Half-float targets and a hand-written pass chain, in this order:
  1. ACES tone mapping and mip bloom
  2. grain and vignette
  3. depth of field
  4. chromatic aberration, plus the sector-line warp (radial blur, split, flash, scaled by scroll speed)
  5. streaks and lens dirt
- Then dithering.
- A grade per chapter (lift, gain, saturation, contrast, tint, exposure, fog, sky), blended by the
  chapter float.
- Night → blue hour → overcast → pit fluorescents → tungsten → dawn.
- The DoF and streak passes load lazily, to protect the budget.

**Phase 5, UI polish and project modals**
- The OFL variable typeface, self-hosted and subset.
- Blur-fade text reveals.
- Pinned labels with real DOM text.
- A custom cursor on fine pointers.
- The checker as a panel over Sector 1; the camera holds while it is open.
- Pit-garage modals with focus trap, Escape and focus return.
- Track-limits styling.
- Canva: the Open Graph image and favicon set (**ask before publishing anything**).

**Phase 6, sound**
- The `audiorective:audiorective` skill.
- Entry choice ("Enter with sound" / "Enter muted"), remembered, muted by default. Nothing loads or
  plays before the choice.
- A synthesized pad and pulse through a low-pass that follows the chapter and scroll speed.
- Synthesized SFX: gantry lights, sector line, verdict, garage door, finish.
- Quiet UI clicks.

**Phase 7, performance and fallbacks**
- Tier details.
- A frame-time watchdog that drops a tier, then offers the basic page.
- Per-chapter loading one ahead, unloading two behind.
- A real progress loader.
- Lighthouse (accessibility ≥ 95) and Chrome DevTools traces: first frame under 3 s on a mid-range
  phone profile, 60 fps desktop, 30 fps low tier.
- Playwright screenshots at 320, 375, 768, 1440 and 2560 px wide.
- A Three.js memory check across a full lap.
- README (how it works, running it, flags, credits and licences).
- The Gmail **draft** to Luvneet with the preview link and checklist (never sent).
- The PR `redesign-3d` → `main`, with screenshots, performance numbers and his to-do list. **Not
  merged.**
