# Hot lap: the 3D portfolio

Design for rebuilding notluvii.github.io as an immersive, scroll-driven 3D site. Written 15 December
2026 on branch `redesign-3d`. Companion notes: `docs/reference-notes.md` (what the reference does and
how) and `docs/concepts/` (the three style frames; this is concept A).

## 1. Intent

Luvneet's site already says one thing: **software that shows its work.** Three tools explain each answer
they give, and a thread in one signal colour (`#d4ff3a`) carries the evidence from one to the next. The
rebuild keeps that idea and gives it a world people remember, at the craft level of an Awwwards Site of
the Day, so it stands out to the people hiring for the roles in his repo description (quality,
manufacturing and data software, web apps; New Brunswick or remote Canada). `docs/role-research.md`
summarizes eight current postings for those roles: every one asks, in its own words, for work that is
verified and explained, which is this site's idea. That file guides which facts lead; it adds none.

The world is his own: he follows F1 and shoots cars (LN Photos). **The site is one lap of an original
night circuit.** The racing line, drawn on the asphalt in the signal colour, is the thread. Telemetry is
how motorsport shows its work, so the interface reads like a quiet telemetry overlay. The lap runs from a
night start into dawn at the finish.

## 2. Goals, non-goals, anti-goals

**Goals**
- A scroll-driven lap: native scrolling moves the camera along the racing line through seven chapters,
  each its own look, blended at the boundaries.
- Every word and number comes from `src/content.ts` (or a manifest in this repo), and every number is in
  the HTML text. Animation only ever sits on top of text that is already right.
- The current page survives intact as the **basic portfolio** at `/basic/`, one click away from every
  screen of the 3D site, and is where reduced motion, no WebGL and weak devices go.
- The in-browser scam checker keeps working, inside the 3D site as well as on the basic page.
- Each tool's known limitation stays visible, at the same weight as its result.
- Budgets (section 9) and accessibility (section 8) are tested in CI, like everything today.

**Non-goals**
- A racing game. There is no car to drive, no lap timer competing with the visitor, no score.
- New facts. If a chapter needs a fact the site and repos don't have, the builder stops and asks.
- A CMS, analytics, or any server. It stays a static site on GitHub Pages.
- A 3D scan or likeness of Luvneet (decided 15 December). The earlier carnival "Midway" work in
  `Documents/Portfolio 3D` is left out and untouched.

**Anti-goals (failure even if it works)**
- It reads as a recreation of an F1 broadcast or a racing game: no F1 marks, team liveries, real
  circuit layouts, broadcast graphics or recognisable game HUDs.
- It reads as a clone of ysuriadesign.co: none of its assets, words, sounds, layout or concept.
- A number on screen that differs from the text, or a "0" that later counts up in the text itself.
- Spectacle that buries the tools: a visitor who scrolls through once must be able to say what each
  tool does and what its limitation is.
- A slow or janky first screen on a mid-range phone.

## 3. Constraints

- **Stack:** the existing Vite + TypeScript project. `src/content.ts` holds the words; `src/render.ts`
  writes HTML at build time through the Vite plugin in `vite.config.ts`. Vitest, Playwright and axe-core
  run in `.github/workflows/site.yml`, which deploys `main` to GitHub Pages.
- **Branch:** all work on `redesign-3d`. Nothing is pushed or merged to `main` without Luvneet's explicit
  OK. The work ends as an unmerged PR.
- **Facts:** only from the live site, `content.ts`, the repo's manifests and his GitHub repos.
- **Licences:** every asset is his own, CC0, or credited with its licence in the README. Fonts are OFL.
- **Ask first:** paid services, sending email, publishing anything (including preview deploys).

## 4. Approaches considered

| | A · Hot lap (chosen) | B · Inspection line | C · Light table |
|---|---|---|---|
| World | One lap of an original night circuit | A production hall, one conveyor | A darkroom light table |
| Thread | Racing line + speed trace | A scan line that leaves measured callouts | A grease-pencil ring |
| Strength | Flying camera path for free; both of his interests | Closest to quality/manufacturing roles | Most personal, cheapest on phones |
| Weakness | Could tip into "racing game" | Less of his personality | Less spectacle; photos may outshine the work |

Luvneet picked **A** on 15 December 2026. B's measured callouts carry over into A's screens.

## 5. The experience

### 5.1 Entry

A short loader (a real progress value from the assets of the first chapter, not a fake counter) then
two buttons over the grid: **Enter with sound** / **Enter muted**. The choice is remembered on the
device; a returning visitor skips the question but can change it from the sound toggle. Default and
fallback: muted. Before the choice, nothing makes a sound and no audio is downloaded.

### 5.2 The lap

The track is one closed, original circuit. The camera rides the racing line at about driver-eye height,
pulling up and out at chapter moments to frame a screen or a garage. Scroll position is the only clock:
scroll back and the lap runs backwards.

| # | Where on the lap | Chapter (content.ts) | Look | What carries the evidence |
|---|---|---|---|---|
| 0 | Grid, start/finish straight | Opening: greeting, lede, the way in | Night, sodium floodlights, wet sheen | The greeting; the start gantry lights in signal colour |
| 1 | Sector 1: braking zone into turn 1 | Scam detection | Night, cool white floodlights | A trackside screen scrubbing the tool's recording; the three moments; "Try it" opens the checker |
| 2 | Sector 2: the esses | Resume Analyzer | Blue hour | Screen with the resume recording; the posting's skills as rows on a timing tower, shared vs missing |
| 3 | Sector 3: back straight under a camera bridge | Vehicle counter | Overcast daylight (matches the Montreal footage) | The annotated traffic frames on a gantry screen; running totals from the manifest |
| 4 | Pit lane | Also built + Experience | Fluorescent pit garages | One project per garage, one at a time; the pit wall lists the roles as "stints" |
| 5 | Paddock | About and how I work, skills, education | Warm tungsten | His car photos on the garage walls; the approach points |
| 6 | Finish, back on the straight at dawn | Contact | Dawn, warm horizon | Availability line, email, LinkedIn, GitHub, resume; "Another lap" returns to the top |

Between chapters the thread literally continues: the scam detector's caught phrases ride the racing line
into sector 2 and turn into the matched skills (today's `thread` content), and the skills turn into the
counter's boxes before sector 3, as on the current site.

**Known limitations** appear in every tool chapter as a **Track limits** note beside the result, in the
same type size as the captions, never hidden behind a hover.

### 5.3 The motif

- **The racing line:** a thin glowing strip on the asphalt in `#d4ff3a`, swinging outside-apex-outside
  through every corner. It is the camera path, so it is always in shot.
- **The trace:** a thin line above the racing line with hairlines down to it, drawing the **visitor's own
  scroll speed** as they go. It is telemetry of their visit, nothing invented. Scroll back and it erases.
- Scene changes at sector lines hide inside a short speed warp (radial blur, chromatic split, a brief
  flash), triggered by crossing the line and scaled by scroll speed.

### 5.4 The interface

Quiet, one typeface, warm off-white text on black, the signal colour as the only accent, one easing
curve (the site's existing `cubic-bezier(0.22, 1, 0.36, 1)`).

- **Always visible:** name (back to the grid), chapter counter (the chapter's place on the lap and its
  position, for example `Sector 1 · 2 / 7`), sound toggle,
  **Basic portfolio** and **Email me** (a `mailto:` link to `site.email`).
- **Track map:** a small outline of the circuit drawn from the same curve data, with the visitor's
  position and the chapters as labelled marks. It is the progress rail and the chapter index; each mark
  is a link to its chapter.
- **Speed readout:** the damped scroll speed shown as km/h, labelled "your scroll speed".
- **Pinned labels:** a few labels anchored to 3D points (a screen's verdict, a garage's project name),
  projected each frame, with real text in the DOM.
- **Text reveals:** chapter copy fades up from a slight blur as its chapter arrives; the words are
  always in the DOM, never typed in.
- **Custom cursor** on fine pointers only; the system cursor stays on touch and when it helps (text fields).

### 5.5 Project modals

In the pit lane, each garage holds one project from `more`. Clicking the garage (or its label, a real
button) opens a modal with the project's summary, kind, year, note and links. Media appears only where
it exists (for example the data charting app's YouTube demo as a link, recordings already in this repo);
no invented visuals. The modal moves focus in, traps it, closes on Escape and the close button, and
returns focus to the garage.

### 5.6 The checker

"Try it on your own text" opens as a panel over the scam chapter with the same markup and the same
`public/vendor/detectors.js` as today (`src/checker.ts`), so it scores exactly as the tool does. The
camera holds while it is open.

### 5.7 Sound (Phase 6)

Built with the audiorective skill (`@audiorective/*`). Default muted; choice remembered.
- **Music:** synthesized in the browser (a slow pad and pulse), so there is no music file to license or
  download. A low-pass filter opens and closes per chapter and with scroll speed.
- **SFX:** synthesized for story moments: the start gantry lights, crossing a sector line, the verdict
  landing on the S1 screen, a garage door, the finish.
- **UI:** small clicks for buttons and modal open/close, very quiet.

## 6. How it's built

### 6.1 Pages and the gate

- `/` is the 3D site; `/basic/` is today's page, kept with its own CSS and scripts. Vite builds both
  (multi-page input). Both are written from `content.ts` at build time.
- A tiny inline script in the head of `/` runs before anything heavy loads and sends the visitor to
  `basic/` (with the same hash) when: `prefers-reduced-motion: reduce`, no WebGL2, or a weak device
  (section 9). Without JavaScript, a `<noscript>` refresh sends them to `basic/`.
- `/`'s HTML still carries every chapter's text as real headings, paragraphs, lists and links, placed in
  the scroll track at the point where its chapter plays. Reading order is scroll order, so a screen
  reader or Tab moves through the lap and the camera follows. The canvas is `aria-hidden`.
- The basic page gets a "3D version" link in its bar; the 3D page has "Basic portfolio" on every screen.
- Old addresses keep working: `404.html` maps them to chapter hashes, which both pages honour.

### 6.2 Scroll to camera

- A tall, invisible scroll track (`#track`). Progress = `scrollY / (trackHeight − innerHeight)`, read on
  a passive scroll listener, damped each frame with a frame-rate-independent exponential
  (`lerp(a, b, 1 − e^(−k·dt))`).
- **Keyframes** (about 40–60) sit along the racing line: position, look-at, focus distance, fov, roll,
  chapter index, flash, and grade weights. Position, look and focus go through Catmull-Rom curves;
  scalars use Catmull-Rom or monotone interpolation where overshoot would show.
- Chapter jump targets come from the keyframes (where the chapter index changes), so the track map,
  the chapter links and the hashes all agree.
- Pointer parallax: a small, critically damped spring on yaw and pitch; off on touch.

### 6.3 The world

- **Procedural first.** The circuit is generated from one closed spline: asphalt, edge lines, kerbs,
  barriers, light towers, hoardings and grandstands are ribbons and instanced meshes laid along it.
  Asphalt, sky and dust are shaders. This keeps downloads small.
- **Modelled hero props** in Blender, exported as GLB and compressed with gltf-transform (Meshopt
  geometry, KTX2 textures): start gantry, screen trusses, timing tower, camera bridge, pit garages, a car
  under a cover in the paddock. Original models only; no downloaded car models or real liveries.
- **Screens:** the recorded WebP sequences in `public/sequences/` become textures on the 3D screens,
  scrubbed by the chapter's local progress, using the existing manifests and their phone/desktop sets.
- **Photos:** LN Photos images on hoardings and garage walls. Source: the public `NotLuvii/ln-photos`
  repo, served at `notluvii.github.io/ln-photos/img/<id>-lg.webp` (its README: "All photographs ©
  LN Photos", his own work). *(My call:)* only photos already published on his photo site; cars and
  places, no identifiable faces; copied into this repo resized and compressed, so the site never
  depends on another repo's paths; Luvneet approves the picks at the Phase 3 preview. If a wall has no
  approved photo, it gets a procedural hoarding instead.
- **Loading per chapter:** the grid needs only the JS, the font and procedural geometry. Each chapter's
  props and textures load while the visitor is one chapter ahead, and unload two chapters behind.

### 6.4 The look (Phase 4)

A hand-written pass chain on half-float render targets, built in this order: tone mapping (ACES fit) +
bloom (mip chain) → grain and vignette → depth of field → chromatic aberration (also the warp) →
anamorphic streaks and lens dirt. Each chapter has a grade (lift, gain, saturation, contrast, tint,
exposure, fog colour and density, sky); grades blend across chapter boundaries by the interpolated
chapter index. Dither at the end.

### 6.5 Quality tiers and debug flags

| Tier | When | Pixel ratio cap | What changes |
|---|---|---|---|
| low | coarse pointer and small screen, or `?q=low` | 1 | no DoF, 4 bloom levels, fewer instances, render scale 0.75 |
| med | default | 1.5 | everything, moderate counts |
| high | `?q=high` | 2 | more particles, full-resolution effects |

A frame-time watchdog drops a tier after sustained slow frames, and offers the basic page if the low tier
still can't hold 30 fps. Flags: `?s=<keyframe>` jump, `?q=low|med|high`, `?clean` (no UI, for captures),
`?perf` (boot timings and a frame-time overlay), `?chapter=<id>`, and `?force3d`, which skips the
weak-device and no-WebGL2 checks in the gate (never reduced motion) so the 3D page can be tested on
headless CI browsers that use software GL. *(My call.)* Gate tests run without it and check that each
condition still sends visitors to `basic/`.

### 6.6 Numbers

Every figure (100/100, 60%, 75%, 50%, 40%, the traffic totals of 32 cars, 3 buses and 1 truck from the
manifest) is written in the HTML text by the build and never rewritten by script. A count-up, if any, is
an `aria-hidden` overlay drawn on top of the real text, which stays in place underneath and is what
tests, crawlers and screen readers read. The current `src/reveal.ts` count-up on the basic page moves to
the same pattern.

### 6.7 Content additions

New words the 3D site needs (sector labels, "Track limits", "Another lap", button labels, image alt text
for photos) go into `content.ts` alongside the rest, so the no-JS page, the basic page and tests can
see them. None of them states a new fact.

## 7. Phases and check-ins

Each phase ends with a preview for Luvneet and a commit on `redesign-3d`. *(My call:)* previews are
screenshots and short screen recordings from a local build, sent in the conversation; a hosted preview
link (Netlify) only once he approves publishing one. Phases 2 and 4 are **hard stops**: the next phase
starts after his reply, and the plan leaves room to rework the camera path or the look from it. After
the other phases the preview goes out and work continues unless he says to wait.

1. **Skeleton:** Three.js in the Vite project, the canvas, the scroll track, damped progress, the HTML UI
   from `content.ts`, the gate, `/basic/`, debug flags. Tests green.
2. **Camera path through grey-box scenes:** the circuit, the keyframes, chapter pacing. **Check-in.**
3. **Motif and art:** racing line and trace, Blender props to compressed GLB, instancing.
4. **Look:** the pass chain in the order above, per-chapter grades and blends. **Check-in.**
5. **UI polish and project modals;** recordings as screen textures.
6. **Sound.**
7. **Performance and fallbacks:** tiers, pixel-ratio cap, per-chapter loading, real loader, watchdog.

Then the PR from `redesign-3d` to `main` with screenshots, performance numbers and a list of what
Luvneet needs to do himself. Not merged.

## 8. Accessibility

- Reduced motion, no WebGL, weak devices and no JavaScript all reach the basic page.
- On the 3D page: a skip link to the basic portfolio first in tab order; every control a real button or
  link with a visible focus ring; chapter links in the track map; modals with focus management; sound off
  by default; contrast of UI text checked against the brightest frame behind it (a scrim where needed);
  text never only in the canvas.
- Lighthouse accessibility ≥ 95 and axe passing on both pages.

## 9. Budgets

- Initial JavaScript under ~300 KB compressed. *(My call:)* "initial" means every script the page
  fetches before its first rendered frame, measured gzipped as GitHub Pages serves it, checked in CI from
  the build output (entry chunk plus its static imports). Three.js, the scroll and camera code and the
  core passes (tone mapping, bloom, grain) are expected to fit in about 200 KB. GSAP stays on the basic
  page only; the depth-of-field and streak passes, GLB/KTX2/Meshopt decoders, audio, modals and the
  checker load on demand. If the core still doesn't fit, more passes move behind a lazy import before
  anything else changes; the budget is not raised without asking.
- First frame under 3 s on a mid-range phone; 60 fps on desktop; at least 30 fps on a mid-range Android
  phone at the low tier. Measured with Chrome DevTools traces and Lighthouse, reported in the PR.
- "Weak device" for the gate: no WebGL2, or a renderer that can't create the float render targets the
  passes need. Phones get the low tier rather than the basic page unless the watchdog says otherwise.

## 10. Testing

- Existing unit and browser tests keep passing against `/basic/`.
- New unit tests: damping, keyframe sampling (continuity, chapter boundaries), tier choice, flag parsing,
  content parity (every string in `content.ts` appears in `/`'s HTML), numbers in text.
- New browser tests for `/`: the gate (reduced motion, no WebGL, no JS), chapter links and hashes,
  keyboard order through the lap, modal focus, the checker, sound default and memory, no horizontal
  overflow, axe, screenshots at 320, 375, 768, 1440 and 2560 px wide, and the JS budget.

## 11. Assets and licences

| Asset | Source | Licence |
|---|---|---|
| Tool recordings and stills | This repo (`public/sequences/`) | His own |
| Traffic footage | "Intersection Pie-IX-Sherbrooke", Thomas1313, Wikimedia Commons | CC BY-SA 4.0 (credited, already) |
| Car photos | ln-photos repo | His own (© LN Photos) |
| 3D props | Modelled for this site in Blender | His own |
| Typeface | An OFL variable family, self-hosted and subset | OFL |
| Sound | Synthesized in the browser | His own |

## 12. Decisions (Luvneet, 15 December 2026)

1. **No 3D scan** of himself. The paddock has no character.
2. **Leave out the Midway work** in `Documents/Portfolio 3D`; nothing there is read or changed.
3. **Email me** is the always-visible contact button: a `mailto:` link to the address in `content.ts`.
4. **The F1 project is now public.** `F1-Driver-Performance-Indicator` is the same project as the "F1
   lap time predictor" in `content.ts`. Its entry is rewritten from the public repo's README, with no
   new claims, and links to the repo and the live site. Draft for Luvneet to check:
   - title: "F1 Driver Performance Indicator" (year stays 2026, as on the site; the note "Private
     repository" goes)
   - summary: "Puts any Formula 1 driver in any F1 car on any circuit and simulates the race thousands
     of times, with ratings learned from 1,155 Grands Prix (1950 to Singapore 2026). The simulator also
     runs in the browser, with a race replay."
   - links: "GitHub" → `https://github.com/NotLuvii/F1-Driver-Performance-Indicator`; "Live site" →
     `https://notluvii.github.io/F1-Driver-Performance-Indicator/` (the address its README gives)
   - `about.interests`: "an F1 lap-time predictor" becomes "an F1 race simulator".

## 13. Left to the builder

The exact circuit shape, keyframe count and placement; which LN Photos images go where (from the
ln-photos `ASSET_MAP.md`); shader details; instance counts per tier; the typeface (OFL, with tabular
figures and a wide range of weights); microcopy for new labels, within section 6.7.
