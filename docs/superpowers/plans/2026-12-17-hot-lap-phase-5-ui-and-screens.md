# Hot lap, Phase 5: the interface, the project sheets and the screens — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the lap's interface: every word from `content.ts` on both pages, every figure in the
text, narrow panels only, the pit lane as one project per garage with a sheet for each, the checker in
a sheet over Sector 1, the recordings playing on the 3D screens, the timing tower's rows, labels pinned
to the garages, the thread riding the racing line from one tool to the next, long jumps cut inside
the warp, text that fades up as its chapter arrives, a custom
cursor on fine pointers, and phones that open each chapter on the scene.

**Architecture:** Sheets are native `<dialog>` elements written by the build from `content.ts`, opened
with `showModal()` by one small helper (`src/lap/dialog.ts`) that holds the page's scroll, so the camera
holds too. The recordings, the tower's rows and the bridge's totals are canvas textures in a lazy chunk
(`src/lap/world/screens.ts`) that loads after the surfaces, fetches a recording's frames only when its
chapter is near, and redraws a texture only when its frame changes. Pins, reveals, the cursor and the
cut decision are small modules in the first bundle; their maths is pure and tested in Node.

**Tech Stack:** three r187 (CanvasTexture, MeshBasicMaterial, Vector3.project), native `<dialog>`, Web
Animations API, IntersectionObserver, Vite, TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-hot-lap-3d-design.md` (§5.2 the lap's evidence, §5.4 the
interface, §5.5 project modals, §5.6 the checker, §6.1 old addresses, §6.3 screens, §6.6 numbers, §6.7
content additions, §8 accessibility, §9 budgets). The Phase 1–4b plans and decision records sit beside
this file; the Phase 2 check-in's open questions 1–3 (phones, the wide pit-lane panel, long jumps) are
answered here.

## Global Constraints

- Every word on either page comes from `src/content.ts` (spec §6.7), including button labels, alt text,
  `aria-label`s, placeholders and the checker's words. From Task 1 on, a test enforces it for every task.
- Every figure is in the HTML text, written by the build and never rewritten by script (spec §6.6).
  Animated numbers are `aria-hidden` overlays beside the real text, never inside it.
- One typeface (the site's), warm off-white text, one accent `#d4ff3a`, one easing curve
  `cubic-bezier(0.22, 1, 0.36, 1)` for every transition and animation this phase adds.
- No new facts. A sheet shows only the project's `more` fields: title, kind, year, note, summary, links.
  No invented media: none of the pit-lane projects has a recording in this repo, so the sheets are words
  and links.
- No panel wider than 36rem (with the map-aware `min()` already in `lap.css`).
- Initial JS stays under 300 KB gzip (now 180.4 KB). The checker module and the screens chunk load on
  demand (spec §9); `npm run budget` fails if either reaches the initial scripts.
- Draw caps hold with the new screen and textures: q=low ≤ 60 calls and ≤ 250k triangles; q=med on
  desktop ≤ 90 calls and ≤ 600k triangles.
- Text, sheets and pins keep 4.5:1 contrast against the frame behind them (spec §8). Every new control
  is a real button or link, with the focus ring, and lands clear of the HUD and the map.
- A screen's texture is redrawn and uploaded only when its frame changes; a recording's frames load only
  while the reader is within one chapter of it and are released two chapters away.
- No new dependencies and no new third-party assets.
- Phase 5 ends with a preview and the Phase 6 plan (spec §7: not a hard stop, but Phase 6's plan waits
  for Luvneet's approval).

## Review Focus

1. **A sheet open while the reader wheels, presses Space or PageDown, resizes or rotates the phone:** the
   page and the camera hold, focus stays inside, Escape, the close button and the backdrop close it, and
   focus returns to the button that opened it. → Tasks 4 and 5.
2. **A long jump while a warp is fading, a sheet is open, or three map links in a row:** one cut per
   jump, the trace starts afresh, the speed reads 0, and the lap rests afterwards. → Task 10.
3. **Frames that fail or arrive slowly:** a screen shows the nearest frame it has (or stays dark), never
   another recording's; frames are released two chapters away; the screens come back after a lost
   context. → Task 6.
4. **Pins at awkward sizes** (a tablet, a landscape phone, 200% browser zoom): a pin never covers a
   panel's text, never shows for a garage behind the camera, and never takes a click where it can't be
   seen. → Task 8.
5. **Keyboard and screen readers through the new structure:** Tab follows reading order across the
   two-panel paddock, the project buttons and the sheets, and every control lands clear of the HUD and
   the map. → Tasks 3 and 4.

---

## Files

| File | Responsibility |
|---|---|
| `src/content.ts` | new `labels`, `counter`, `checkerCopy`, and `lap.close`, `lap.kmh`, `lap.tower` |
| `src/render.ts` | the basic page, its words from `content.ts`; a shared `totals()` |
| `src/lap/render.ts` | the lap page: panels per stop, the pit-lane list, the sheets, the checker sheet |
| `src/checker.ts` | the checker, its words from `content.ts` and the tabs' `data-placeholder` |
| `src/reveal.ts` | the basic page's count-up overlay beside its figure, not inside it |
| `src/lap/dialog.ts` | opening and closing sheets; the scroll hold |
| `src/lap/garages.ts` | where the camera stops at each garage; which garage it is at |
| `src/lap/screens.ts` | pure: reading windows, frame for progress, cover rectangles, canvas sizes |
| `src/lap/world/screens.ts` | lazy: frames to canvas textures on the three screens, the bridge's totals |
| `src/lap/world/tower.ts` | lazy: the timing tower's rows |
| `src/lap/pins.ts` | projecting garage pins onto the screen |
| `src/lap/thread.ts` | the thread's words riding the racing line between the tools |
| `src/lap/reveal.ts` | panels fading up as their stop arrives |
| `src/lap/cursor.ts` | the custom cursor on fine pointers |
| `src/lap/look/warp.ts` | `kick()` and `isCut()` for long jumps |
| `src/lap/flags.ts` | `LEGACY` ids and `startId()` |
| `src/lap/landmarks.ts`, `src/lap/path.ts` | Sector 2's screen; slots and windows shared, not repeated |
| `src/lap/main.ts`, `src/lap/lap.css`, `src/lap/panels.ts` | wiring, layout |
| `tools/budget.mjs` | the checker and the screens chunk stay out of the initial scripts |

---

### Task 1: Every word from content.ts

**Files:**
- Modify: `src/content.ts`, `src/render.ts`, `src/lap/render.ts`, `src/checker.ts`, `src/lap/hud.ts`
- Create: `tests/words.test.ts`
- Test: `tests/words.test.ts`, `tests/checker.test.ts`, `tests/render.test.ts`, `tests/lap-render.test.ts`

**Interfaces:**
- Produces (in `content.ts`):
  - `labels`: `seeWork`, `resume`, `pdf`, `resumePdf`, `scroll`, `newTab`, `alsoBuilt`, `experience`,
    `about`, `howIWork`, `skills`, `contact`, `coursework`, `alsoUsed`, `from`, `knownLimitation`,
    `writeEmail`, `copyEmail`, `skipToWork`, `mainNav`, `work`, `pauseMotion`, `resumeMotion`,
    `backToTop`, `linkedin`, `github` — each the exact words the pages show today.
  - `counter: { car: "Cars", bus: "Buses", truck: "Trucks" }`
  - `checkerCopy`: `title`, `note`, `kindsLabel`, `inputLabel`, `empty`, `sample`, `noScript`,
    `kinds: Record<Kind, { tab: string; placeholder: string; sample: string }>`, and the result list's
    labels (`warnings(n)`, `none`) — the words `checker.ts` and `render.ts`'s `checker()` show today,
    `SAMPLES` included.
  - `lap.kmh: "km/h"`, `lap.close: "Close"`, `lap.tower: { shared: "Shared", missing: "Missing" }`.

The pages read the same after this task; only where the words live changes.

- [ ] **Step 1: Write the failing test** (`tests/words.test.ts`)
```ts
import { renderBody, renderHead } from "../src/render";
import { renderLapBody, renderLapHead } from "../src/lap/render";
import * as content from "../src/content";

/** Every string in content.ts, however deep. */
const strings = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);
const ALL = strings(content);
/** The words a page shows or announces: text nodes, and aria-label, alt, placeholder, title and
    data-placeholder values, split at the joiners the builders put between content strings. */
function fragments(html: string): string[] { /* strip <script>/<style>, read text and those attributes,
  decode entities, split on " · ", ", ", ": ", " / ", " (", ")" and newlines, trim, drop empties */ }
const fromContent = (f: string) => /^[\d\s%.,/:·–—+()-]*$/.test(f) || ALL.some((s) => s.includes(f));

it.each([
  ["the lap", renderLapHead() + renderLapBody()],
  ["the basic page", renderHead() + renderBody()],
])("every word %s shows comes from content.ts", (_, html) => {
  expect(fragments(html).filter((f) => !fromContent(f))).toEqual([]);
});
```
  In `tests/checker.test.ts`: "each tab's placeholder and sample are content.ts's" — after
  `mountChecker` on the rendered markup, selecting each tab sets the textarea's `placeholder` to
  `checkerCopy.kinds[kind].placeholder`, and "try a sample" fills `checkerCopy.kinds[kind].sample`.
- [ ] **Step 2: Run** `npx vitest run tests/words.test.ts tests/checker.test.ts` — Expected: FAIL, listing
  "See the work", "Also built", "Cars", "km/h", "Try it on your own text", … and the placeholder test.
- [ ] **Step 3: Implement.** Add the content above; `render.ts`, `lap/render.ts` and `checker()` read it;
  each checker tab carries `data-placeholder`; `checker.ts` reads placeholders from its tabs and samples
  and result labels from `checkerCopy`; the HUD's unit reads `lap.kmh`.
- [ ] **Step 4: Run** `npx vitest run` and `npm run build`, then
  `npx playwright test --grep-invert "the greeting turns the name into each phrase"` — Expected: all
  pass (the pages are unchanged).
- [ ] **Step 5: Commit** — `git commit -m "Every word on both pages from content.ts, the checker's too"`

### Task 2: Every figure in the text, on the basic page too

**Files:**
- Modify: `src/render.ts`, `src/lap/render.ts`, `src/reveal.ts`, `src/content.ts` (`counter.final`)
- Test: `tests/render.test.ts`, `e2e/story.spec.ts`

**Interfaces:**
- Produces: `totals(): string` exported from `src/render.ts` (moved from `lap/render.ts`): a `dl.totals`
  of the manifest's final counts, `counter.car|bus|truck` as terms, real text, not `aria-hidden`, under a
  `counter.final` caption ("Counted by the end of the clip").

Answers the Phase 1–2 deferred minors: the overlay inside `.figure` made its text read "75%0%" while
counting, and the basic page's traffic totals were only in an `aria-hidden` counter rewritten from 0.

- [ ] **Step 1: Write the failing tests**
  - `tests/render.test.ts`: "the basic page states the traffic totals in its text" — in `renderBody()`
    with the manifest's totals set, outside every `aria-hidden` subtree, a `dl.totals` pairs `Cars`/`32`,
    `Buses`/`3`, `Trucks`/`1`.
  - `e2e/story.spec.ts`: "each figure reads its true value while it counts" — scroll the experience into
    view and, within the count-up's 1.2 s, every `.figure`'s `textContent` is exactly its value ("75%",
    "50%", …) and its `.figure-count` overlay is a sibling, not a child.
- [ ] **Step 2: Fail** (`npx vitest run tests/render.test.ts`; build, then the story spec with `-g "true value"`).
- [ ] **Step 3: Implement.** `totals()` in `render.ts`, used by both pages; `reveal.ts` inserts the
  overlay after the figure in a wrapper positioned over it.
- [ ] **Step 4: Run** unit, build, story spec — Expected: PASS, the basic page's look unchanged apart
  from the totals line.
- [ ] **Step 5: Commit** — `git commit -m "Figures stay true while they count, and the traffic totals are in the basic page's text"`

### Task 3: No wide panels: a stop can hold two, and the paddock takes Experience

**Files:**
- Modify: `src/lap/render.ts`, `src/lap/lap.css`, `src/lap/panels.ts`
- Test: `tests/lap-render.test.ts`, `e2e/lap.spec.ts`, `e2e/look.spec.ts`

**Interfaces:**
- Produces: `stop(id, panels: string[], after?)` in `lap/render.ts`: each panel in its own `.stick`
  (`flex: 1`), so each holds still through an equal share of its stop. The pit lane has one panel
  (Also built). The paddock has two: Experience and education first, then About, How I work, Skills.

*(Plan's call, answering Phase 2 question 2 and Phase 4 note 4:)* the 52rem two-column panels darkened
about 70% of a wide screen and covered the garage shots. The pit lane's camera stops at a garage per
project from 0.19 to 0.87 of the chapter, so its one panel holds the project list throughout; Experience
moves to the paddock, which follows on from "what I built" with "where I worked", and the spec already
puts education there. The approved pacing (the spans) is unchanged.

- [ ] **Step 1: Write the failing tests**
  - `tests/lap-render.test.ts`: "the paddock holds Experience then About, each in its own panel" —
    `#paddock` has two `.panel`s; the first contains `#experience` and every role's title and the
    degree; the second contains `#about`, `labels.howIWork` and every skill group; `#pit-lane` has one
    panel and no role text.
  - `e2e/lap.spec.ts`: "no panel is wider than 36rem" (desktop, every stop: each `.panel` ≤ 576 px).
  - Rewrite "on a large screen, every chapter's text stays on screen all through its chapter" as "… each
    panel's text stays on screen all through its share of the chapter".
  - `e2e/look.spec.ts`: "the scrim's dark part covers at most 45% of a wide screen" — at 1440 × 900, in
    every stop, the panel's `::before` box minus its fade (`--scrim-fade`) is ≤ 648 px wide.
- [ ] **Step 2: Fail.** **Step 3: Implement**; drop the `.stop-pit-lane .panel, .stop-paddock .panel`
  52rem rules.
- [ ] **Step 4: Run** unit, build, the lap and look specs — the Tab, Shift+Tab, landscape-phone and
  contrast tests included — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Narrow panels only: the paddock takes Experience, in a panel of its own"`

### Task 4: The pit lane: one project per garage, each with its sheet

**Files:**
- Create: `src/lap/dialog.ts`, `src/lap/garages.ts`, `tests/lap-garages.test.ts`
- Modify: `src/lap/render.ts`, `src/lap/path.ts`, `src/lap/main.ts`, `src/lap/lap.css`
- Test: `tests/lap-garages.test.ts`, `tests/lap-render.test.ts`, `tests/lap-path.test.ts`, `e2e/lap.spec.ts`

**Interfaces:**
- Produces:
```ts
// src/lap/garages.ts
export const HOLD = 0.045;                                    // how long the camera holds at a garage
export const garageSlot = (i: number, n: number) => 0.3 + (i * 0.62) / n; // pit-lane local progress
/** The garage the camera is at: i from halfway after the previous garage's hold to halfway before the
    next one's slot, −1 before the first or after the last (beyond half a gap). */
export function garageAt(local: number, n: number): number;
// src/lap/dialog.ts
/** Opens a sheet as a modal: focus moves to its heading, the page behind is inert and holds its scroll
    (so the camera holds), Escape, [data-close] and a click on the backdrop close it, and focus returns
    to `opener`. */
export function openDialog(dialog: HTMLDialogElement, opener: HTMLElement | null): void;
/** Wires every [data-opens="<id>"] button in `root` to the dialog with that id, once. */
export function bindDialogs(root?: ParentNode): string[];
export function dialogOpen(): boolean;
```
- `__lap.garage: number` (the garage the camera is at, −1 elsewhere).

The pit-lane panel: `labels.alsoBuilt`, then an `ol.garages` with one `li[data-garage=i]` per project
(content order, as the garages stand): a `button.garage[data-opens="project-<slug>"]
[aria-haspopup=dialog]` with the title, and `kind, year` under it. Each project's sheet is a
`dialog.sheet#project-<slug>[aria-labelledby]` after the list: its heading (`tabindex=-1`), `kind, year ·
note`, the summary, the links, and a `lap.close` button. While the camera is at garage i, `li[data-garage=i]`
carries `data-now` (a signal marker; visual only). The page holds its scroll with `html[data-dialog]
{ overflow: hidden }` and `html { scrollbar-gutter: stable }`, so nothing shifts.

- [ ] **Step 1: Write the failing tests**
```ts
// tests/lap-garages.test.ts
const n = more.length;
it("names the garage the camera holds at, and none before or after", () => {
  for (let i = 0; i < n; i++) expect(garageAt(garageSlot(i, n) + HOLD / 2, n)).toBe(i);
  expect(garageAt(0.1, n)).toBe(-1);
  expect(garageAt(0.97, n)).toBe(-1);
});
it("hands over halfway between two garages", () => {
  const mid = (garageSlot(2, n) + HOLD + garageSlot(3, n)) / 2;
  expect(garageAt(mid - 1e-4, n)).toBe(2);
  expect(garageAt(mid + 1e-4, n)).toBe(3);
});
```
  - `tests/lap-path.test.ts`: "the camera stops square on each garage at its slot" — the pit-lane
    keyframes come in pairs at `globalT(4, garageSlot(i, n))` and `+ HOLD` (the path is unchanged).
  - `tests/lap-render.test.ts`: "one button per project, each opening a sheet with its words" — buttons
    in `more` order; each `data-opens` names a unique `dialog.sheet` holding that project's summary,
    `kind`, `year`, `note` (where set) and every link; no project's summary appears outside its sheet.
  - `e2e/lap.spec.ts` (desktop and phone):
    - "a project's button opens its sheet, and Escape brings focus back" — click → the dialog is open and
      its heading focused; Escape → closed, focus on the button.
    - "Tab stays inside an open sheet" — 20 Tabs, `activeElement` always inside it.
    - "the close button and the backdrop close a sheet".
    - "with a sheet open, the page and the camera hold" — wheel 2000, Space, PageDown and a resize to
      1200 × 800 → `scrollY` and `__lap.target` unchanged; after closing, `scrollY` is what it was.
    - "the garage the camera is at is marked in the list" — scroll to `garageSlot(3, n) + HOLD / 2` →
      `li[data-garage="3"][data-now]` and `__lap.garage === 3`.
    - axe passes with a sheet open.
- [ ] **Step 2: Fail.** **Step 3: Implement**; `path.ts` uses `garageSlot` and `HOLD` instead of its
  literals; `main.ts` binds the sheets at load (before the first frame) and sets `data-now` from
  `chapterAt(t)` when the chapter is the pit lane.
- [ ] **Step 4: Run** unit, build, lap spec (Tab tests included), words test — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "The pit lane: a project per garage, each with a sheet of its own"`

### Task 5: The checker opens over Sector 1, and the camera holds

**Files:**
- Modify: `src/lap/render.ts`, `src/lap/main.ts`, `src/lap/lap.css`, `tools/budget.mjs`
- Test: `tests/lap-render.test.ts`, `tests/budget.test.ts`, `e2e/lap.spec.ts`

**Interfaces:**
- Consumes: `openDialog`, `bindDialogs` (Task 4); `checkerCopy` (Task 1).
- Produces: `dialog.sheet.try#try` in the Sector 1 stop holding `checker()`'s markup and a close
  button; a `button.pill[data-opens=try]` reading `checkerCopy.title` in the Sector 1 panel's actions.
  The checker module (`src/checker.ts`, via `mount-checker.ts`) is imported the first time the sheet
  opens. The basic page keeps its checker inline, unchanged.

- [ ] **Step 1: Write the failing tests**
  - `tests/lap-render.test.ts`: "the checker is a sheet in Sector 1, opened by a button in its panel".
  - `tests/budget.test.ts`: the budget check reports "The checker is in the lap's initial scripts" when
    an initial script carries the checker's marker (a string only `checker.ts`'s code holds).
  - `e2e/lap.spec.ts`: update "the scam checker works on the lap, as the tool does" to open the sheet
    first; add "while the checker is open, the camera holds" (type into it, wheel, PageDown → `__lap.target`
    unchanged) and "the checker's code loads when its sheet first opens" (no request for its chunk
    before the click; one after).
- [ ] **Step 2: Fail.** **Step 3: Implement**; remove the lap's inline `.stop .try` card styles.
- [ ] **Step 4: Run** unit, build, `npm run budget`, lap spec — Expected: PASS; the budget stays near
  180 KB (the checker leaves it).
- [ ] **Step 5: Commit** — `git commit -m "The checker opens in a sheet over Sector 1, and loads when it opens"`

### Task 6: The recordings play on the screens

**Files:**
- Create: `src/lap/screens.ts`, `src/lap/world/screens.ts`, `tests/lap-screens.test.ts`
- Modify: `src/lap/landmarks.ts`, `src/lap/path.ts`, `src/lap/main.ts`, `tools/budget.mjs`
- Test: `tests/lap-screens.test.ts`, `tests/lap-landmarks.test.ts`, `tests/lap-dressing.test.ts`,
  `e2e/lap.spec.ts`

**Interfaces:**
- Consumes: `loadOrder`, `nearest`, `frameUrl`, `viewAt`, `countsAt`, `Manifest` from `src/sequence.ts`;
  `chapterAt`, `globalT`; `counter` (Task 1).
- Produces:
```ts
// src/lap/screens.ts
export type ToolStop = "scam-detection" | "resume-analyzer" | "vehicle-counter";
/** Where each tool's landmark fills the reading shot, in its chapter's local progress. */
export const READING: Record<ToolStop, [number, number]> = { "scam-detection": [0.38, 0.78], "resume-analyzer": [0.36, 0.8], "vehicle-counter": [0.38, 0.8] };
/** The recording's frame at local progress `local`: the first before the window, the last after it. */
export function frameAt(local: number, window: [number, number], frames: number): number;
/** The source rectangle that fills a face of `aspect` (w/h) without stretching: `view` (or the whole
    frame) grown to the face's shape about its centre, then moved to lie inside the frame. */
export function coverRect(frame: [number, number], view: View | null, aspect: number): View;
export function canvasSize(face: "screen" | "strip", tier: Tier): [number, number];
// src/lap/world/screens.ts (lazy, with tower.ts)
export type ScreenState = { frame: number; loaded: number; frames: number; drawn: number; counts?: { car: number; bus: number; truck: number } };
export function createScreens(world: Group, tier: Tier, base: string): {
  update(t: number): boolean; // true when a texture changed, so the lap draws
  state(): Record<ToolStop, ScreenState>;
  dispose(): void;
};
```
- `__lap.screens(): Record<ToolStop, ScreenState> | null`.

What goes where: scam (desktop set) on Sector 1's screen; resume (desktop set) on a **new screen beside
Sector 2's timing tower** (spec §5.2 asks for both; Phase 3 built only the tower); traffic on the camera
bridge's 12 × 2.2 m strip: the frame at the strip's left (16:9 at full height), the running totals for
that frame (`countsAt`) across the rest, `counter` words, figures in the signal colour, the site's font
(drawn after `document.fonts.load`). The 16:10 recordings fill the 16:9 faces through `coverRect` with the
manifest's `views`. Canvas sizes: `screen` 512 × 288 on low, 1024 × 576 otherwise; `strip` 512 × 94 on
low, 1024 × 188 otherwise. A screen is a `MeshBasicMaterial` with the canvas as its map, a little brighter
than white so it reads as lit, but not so bright that its bloom reaches the panel's text. Frames load
(in `loadOrder`, as `Image`s) while the chapter index is within one of the screen's stop, and are
dropped two away; until a frame is in, a screen shows the nearest loaded one, or stays dark.

- [ ] **Step 1: Write the failing tests**
```ts
// tests/lap-screens.test.ts
it("plays each recording across its reading window, first frame to last", () => {
  const w = READING["scam-detection"];
  expect(frameAt(w[0], w, 74)).toBe(0);
  expect(frameAt(w[1], w, 74)).toBe(73);
  expect(frameAt(0, w, 74)).toBe(0);
  expect(frameAt(1, w, 74)).toBe(73);
  for (let l = 0; l < 1; l += 0.01) expect(frameAt(l + 0.01, w, 74)).toBeGreaterThanOrEqual(frameAt(l, w, 74));
});
it("each window is where the camera looks at its landmark", () => {
  // every keyframe from a window's start up to (not including) its end looks within 1 m of the landmark's
  // middle; the keyframe at its end doesn't
});
it("fills a 16:9 face with a 16:10 view, without stretching, inside the frame", () => {
  const r = coverRect([1600, 1000], [400, 75, 1200, 750], 16 / 9);
  expect(r[2] / r[3]).toBeCloseTo(16 / 9, 3);
  expect(r[0]).toBeGreaterThanOrEqual(0);
  expect(r[1]).toBeGreaterThanOrEqual(0);
  expect(r[0] + r[2]).toBeLessThanOrEqual(1600);
  expect(r[1] + r[3]).toBeLessThanOrEqual(1000);
});
it("sizes the canvases by tier", () => {
  expect(canvasSize("screen", "low")).toEqual([512, 288]);
  expect(canvasSize("screen", "med")).toEqual([1024, 576]);
  expect(canvasSize("strip", "low")).toEqual([512, 94]);
  expect(canvasSize("strip", "high")).toEqual([1024, 188]);
});
```
  - `tests/lap-landmarks.test.ts`: "Sector 2's screen and tower are both in the reading shot, neither
    hiding the other" — at `PATH(globalT(2, 0.5))`, every corner of both boxes projects inside the view
    and their screen rectangles don't overlap; `path.ts`'s screen lookup names Sector 1's screen.
  - `tests/lap-dressing.test.ts`: "the new screen displaces no boards" — still 12 hoardings (every photo
    keeps its board), and the towers and trees keep their counts within 5%.
  - `e2e/lap.spec.ts`:
    - "the recordings play as their chapters pass" — `#scam-detection`, settled, scroll to
      `READING` middle → `screens()["scam-detection"].frame` within 2 of `frameAt`, `drawn > 0`; the
      bridge at its window's end shows the manifest's final totals in `state()`.
    - "frames load only near their chapter" — fresh page at the grid: no `/sequences/` requests in 5 s;
      at `#scam-detection`: scam and resume frames requested, traffic none.
    - "a frame that can't load leaves the screen on the nearest it has" — abort every third scam frame:
      no page errors, `drawn > 0`, the frame drawn is a loaded one.
    - Extend "losing the WebGL context keeps the text, and rendering comes back" — after the restore the
      screens draw again (`drawn` grows) at the same frame.
    - The draw-budget tests pass unchanged (they now include Sector 2's screen).
- [ ] **Step 2: Fail.** **Step 3: Implement**; the screens chunk loads after the surfaces settle; the
  frame loop calls `update(t)` on drawn frames and on scroll, and draws when it returns true; the budget
  tool reports the screens chunk in the initial scripts.
- [ ] **Step 4: Run** unit, build, `npm run budget`, lap and look specs — Expected: PASS; the contrast
  test at each tool's reading moment passes with its screen playing.
- [ ] **Step 5: Commit** — `git commit -m "The recordings play on the screens, scrubbed by the lap; a screen for the resume in Sector 2"`

### Task 7: The timing tower's rows

**Files:**
- Create: `src/lap/world/tower.ts`
- Modify: `src/lap/world/screens.ts`, `src/lap/main.ts`
- Test: `tests/lap-screens.test.ts`, `e2e/lap.spec.ts`

**Interfaces:**
- Consumes: `READING` (Task 6); the resume manifest's `result`; `lap.tower` (Task 1).
- Produces:
```ts
export type Row = { skill: string; shared: boolean };
/** Top down: the skills the recorded resume shares, in the manifest's order, then those it's missing. */
export function towerRows(result: { matched: string[]; missing: string[] }): Row[];
/** Rows lit at the chapter's local progress: none before the window, all by its end, top down. */
export function rowsLit(local: number, window: [number, number], n: number): number;
export function paintTower(tower: Object3D, rows: Row[], tier: Tier): { light(n: number): boolean; dispose(): void };
```
- `__lap.tower(): { rows: Row[]; lit: number } | null`.

Each `tower-row-i` (0 at the top) gets the skill on the left and `lap.tower.shared` or `.missing` on the
right; shared rows in the signal colour, missing rows dim with a hollow marker; unlit rows dark. No
positions, timing gaps or broadcast styling (anti-goal: no recognisable F1 graphics).

- [ ] **Step 1: Write the failing tests**
```ts
it("lists the shared skills, then the missing ones, as the recording found them", () => {
  const rows = towerRows(resume.result);
  expect(rows.map((r) => r.skill)).toEqual([...resume.result.matched, ...resume.result.missing]);
  expect(rows.filter((r) => r.shared)).toHaveLength(6);
  expect(rows).toHaveLength(10); // one per tower-row mesh
});
it("lights the rows top down through the reading window, and unlights them going back", () => {
  const w = READING["resume-analyzer"];
  expect(rowsLit(w[0] - 0.01, w, 10)).toBe(0);
  expect(rowsLit(w[1], w, 10)).toBe(10);
  expect(rowsLit((w[0] + w[1]) / 2, w, 10)).toBe(5);
});
```
  - e2e "the timing tower lights its rows as Sector 2 passes": before the window `lit === 0`; at its end
    `lit === 10`; scrolling back to its start, 0 again.
- [ ] **Step 2: Fail.** **Step 3: Implement** (one canvas per row, 512 × 64, or 256 × 32 on low; a row
  repaints only when it lights or unlights).
- [ ] **Step 4: Run** unit, build, lap spec, the draw-budget tests — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "The timing tower lists the skills the resume shares and those it's missing"`

### Task 8: Pins on the garages

**Files:**
- Create: `src/lap/pins.ts`, `tests/lap-pins.test.ts`
- Modify: `src/lap/render.ts`, `src/lap/main.ts`, `src/lap/lap.css`
- Test: `tests/lap-pins.test.ts`, `e2e/lap.spec.ts`

**Interfaces:**
- Consumes: `LANDMARKS` (the garages), `openDialog` (Task 4), the stage's camera.
- Produces:
```ts
/** A world point in CSS pixels, and whether it is in front of the camera and inside the viewport. */
export function toScreen(p: Vec3, camera: Camera, width: number, height: number): { x: number; y: number; front: boolean; inside: boolean };
/** Places each garage's pin over the top of its opening. A pin shows only in the pit lane (and the
    chapters either side), in front of the camera, on screen, and wholly right of the panel's text. */
export function updatePins(camera: Camera, size: { width: number; height: number }, chapter: number, textRight: number): void;
```
- `__lap.pins(): { name: string; x: number; y: number; shown: boolean }[]`.

*(Plan's call:)* pins name the garages only: the screens now carry each tool's verdict in its own
recording, and nothing else in the scene names a garage. A pin is a pointer shortcut (`aria-hidden`, out
of the tab order) that opens its project's sheet; the list's buttons are the way in for keyboards and
screen readers. Pins move with `transform` only, are written only when they move more than 0.5 px, and
are hidden where the map is a bar (phones) and under `?clean`.

- [ ] **Step 1: Write the failing tests**
```ts
// a camera at the origin looking down −z, 90° fov, 1000 × 500
it("puts a point straight ahead at the centre, and one behind out of view", () => {
  expect(toScreen([0, 0, -10], cam, 1000, 500)).toMatchObject({ x: 500, y: 250, front: true, inside: true });
  expect(toScreen([0, 0, 10], cam, 1000, 500).front).toBe(false);
  expect(toScreen([50, 0, -10], cam, 1000, 500).inside).toBe(false);
});
```
  - e2e (desktop): "at each garage, its pin shows over it and clear of the text" — at `garageSlot(i)`
    + `HOLD / 2`, pin i is shown, and no shown pin's box meets the panel's text boxes (also at 1024 × 768
    and at 200% zoom); "clicking a garage's pin opens its project's sheet"; "no pins outside the pit lane
    and its neighbours". Phone: "no pins on phones".
- [ ] **Step 2: Fail.** **Step 3: Implement.**
- [ ] **Step 4: Run** unit, build, lap spec, axe — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Pins name the garages and open their projects"`

### Task 9: The thread rides the line from one tool to the next

**Files:**
- Create: `src/lap/thread.ts`, `tests/lap-thread.test.ts`
- Modify: `src/lap/render.ts`, `src/lap/main.ts`, `src/lap/lap.css`
- Test: `tests/lap-thread.test.ts`, `e2e/lap.spec.ts`

**Interfaces:**
- Consumes: `toScreen` (Task 8), `READING` (Task 6), `thread.phrases`, `thread.skills`, `circuit`,
  `chapterStart`, `globalT`.
- Produces:
```ts
export type Carried = { u: number; text: string; box: boolean };
/** What the thread carries at lap progress t, riding the racing line ahead of the camera: from the end
    of Sector 1's reading window, the phrases the scam tool caught; across the line into Sector 2 they
    become the skills the resume matched; from the end of Sector 2's window those ride on, and across the
    line into Sector 3 they become empty boxes, the counter's own mark, until the bridge's screen is
    in the reading shot. Nothing elsewhere. */
export function threadAt(t: number): Carried[];
```
- `__lap.thread(): Carried[]`.

The spec has had this since the design (§5.2), and no phase had built it: the basic page's thread, in
3D. Each carried word is a label (`aria-hidden`: the real words are the `p.thread-line` paragraphs,
already in the text) projected from 1.2 m above the racing line at 25, 45, 65 and 85 m ahead of the
camera, so the words travel with the reader; a box is an outlined rectangle in the signal colour. The
phrases become skills, and the skills boxes, at the chapter line, inside the warp. Labels show under the
pins' rules (in front, on screen, right of the panel's text; none on phones).

- [ ] **Step 1: Write the failing tests**
```ts
const s1End = globalT(1, READING["scam-detection"][1]);
const s2End = globalT(2, READING["resume-analyzer"][1]);
it("carries nothing before Sector 1's screen is read, or once Sector 3's is", () => {
  expect(threadAt(s1End - 0.002)).toEqual([]);
  expect(threadAt(globalT(3, READING["vehicle-counter"][0]) + 0.001)).toEqual([]);
});
it("carries the caught phrases up to the line, and the matched skills after it", () => {
  expect(threadAt(chapterStart(2) - 0.001).map((c) => c.text)).toEqual([...thread.phrases]);
  expect(threadAt(chapterStart(2) + 0.001).map((c) => c.text)).toEqual([...thread.skills]);
});
it("turns the skills into boxes at the line into Sector 3", () => {
  expect(threadAt(s2End + 0.001).map((c) => c.text)).toEqual([...thread.skills]);
  const boxes = threadAt(chapterStart(3) + 0.001);
  expect(boxes.every((c) => c.box && c.text === "")).toBe(true);
  expect(boxes).toHaveLength(thread.skills.length);
});
it("rides ahead of the camera, in order", () => {
  const c = threadAt(chapterStart(2) - 0.001);
  for (let i = 1; i < c.length; i++) expect(c[i].u).toBeGreaterThan(c[i - 1].u);
});
```
  - e2e (desktop): "the thread carries the phrases into Sector 2 and the skills into Sector 3" — just
    before and after each line, the shown labels read what `threadAt` says and none meets the panel's
    text. Phone: none shown.
- [ ] **Step 2: Fail.** **Step 3: Implement** (labels written only when they move or change).
- [ ] **Step 4: Run** unit, build, lap spec, words test — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "The thread carries the caught phrases into the skills, and the skills into boxes, along the racing line"`

### Task 10: Long jumps cut inside the warp; old addresses land

**Files:**
- Modify: `src/lap/look/warp.ts`, `src/lap/flags.ts`, `src/lap/main.ts`
- Test: `tests/lap-warp.test.ts`, `tests/lap-flags.test.ts`, `e2e/lap.spec.ts`, `e2e/look.spec.ts`

**Interfaces:**
- Produces:
```ts
// warp.ts
/** A jump the camera shouldn't fly: the scroll moved two or more chapter lines in one frame. */
export const isCut = (fromTarget: number, toTarget: number) => linesBetween(fromTarget, toTarget) >= 2;
Warp.kick(): void; // strikes a full-strength warp now, whatever the cooldown
// flags.ts
export const LEGACY: Record<string, string> = { work: "scam-detection", top: "grid", try: "scam-detection" };
export function startId(hash: string): string; // hashId, then LEGACY
```
- `__lap.cuts: number`.

*(Plan's call, answering Phase 2 question 3:)* a map link, "Another lap", Home or End that crosses two
or more chapter lines no longer flies the whole lap backwards at 360 km/h: the camera cuts there at the
peak of a full warp (spec §5.3: scene changes hide inside the warp), the trace starts afresh, and the
speed reads 0. A jump to the next or previous chapter ("See the work") still flies. A cut never happens
on the first frame or at boot (deep links still never warp). Old `/#work` and `/#top` land on Sector 1
and the grid; `/#try` lands on Sector 1 with the checker's sheet open.

- [ ] **Step 1: Write the failing tests**
```ts
it("cuts a jump across two chapter lines, and flies one across a single line", () => {
  expect(isCut(0.01, chapterStart(2) + 0.01)).toBe(true);
  expect(isCut(0.01, chapterStart(1) + 0.01)).toBe(false);
  expect(isCut(0.99, 0.01)).toBe(true);
});
it("a kick strikes at full strength even inside the cooldown, then fades to 0", () => { /* … */ });
it("maps old ids to where they are on the lap", () => {
  expect(startId("#work")).toBe("scam-detection");
  expect(startId("#top")).toBe("grid");
  expect(startId("#pit-lane")).toBe("pit-lane");
});
```
  - e2e (`lap.spec.ts`): "a map link far away cuts there inside a warp" — from the grid, click the
    Finish link: within 300 ms `t === target`, `cuts` is 1, `velocity` 0, `look().warp > 0`, and within
    1 s the warp is 0 and the trace's `drawn` is 0; "Another lap cuts back to the grid"; "See the work
    still flies" (100 ms after the click `t < target`); "three map links in a row make three cuts and the
    lap rests after"; "/#work, /#top and /#try land where they used to".
  - `look.spec.ts`: "a deep link never warps" still passes.
- [ ] **Step 2: Fail.** **Step 3: Implement** in the frame loop: compare this frame's scroll target with
  the last frame's; on a cut, `progress.snap()`, `jumped = true`, `warp.kick()`, `cuts++`.
- [ ] **Step 4: Run** unit, build, lap and look specs (End/Home, the speed and trace tests included) —
  Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Long jumps cut inside the warp instead of flying the lap backwards; old addresses land"`

### Task 11: Text that fades up as its chapter arrives, and a cursor for fine pointers

**Files:**
- Create: `src/lap/reveal.ts`, `src/lap/cursor.ts`
- Modify: `src/lap/main.ts`, `src/lap/lap.css`, `e2e/lap-helpers.ts`
- Test: `e2e/lap.spec.ts`, `e2e/look.spec.ts`

**Interfaces:**
- Produces:
```ts
export const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** The first time a stop comes within 15% of the screen's foot, its panels' blocks fade up from
    opacity 0, blur(6px) and 0.5rem down, 60 ms apart, 700 ms each (Web Animations, so the page's own
    state is the finished one: the words are always there). Nothing under reduced motion. */
export function revealPanels(root?: ParentNode): void;
/** A 10 px ring that follows a fine pointer (critically damped), grows to 2.5× over links and buttons,
    and gives way to the system cursor over text fields and while a sheet is open. null (and the system
    cursor) on coarse pointers, forced colours or reduced motion. */
export function mountCursor(doc?: Document): HTMLElement | null;
```
- `e2e/lap-helpers.ts`: `revealed(page)` waits until `document.getAnimations()` holds no running reveal.

- [ ] **Step 1: Write the failing tests**
  - "a chapter's text fades up as it arrives, and is in the page all along" — fresh page: Sector 1's
    blocks have their text and computed opacity 1 before it arrives; scrolling into it starts one
    animation per block, all finished at opacity 1 within 1.5 s; scrolling back and forth doesn't replay.
  - "the cursor follows the pointer, grows over a link and gives way over the checker's text box" —
    desktop: `.cursor` exists and reaches the pointer within 300 ms; over a link its `data-state` is
    `link`; with the checker open, `.cursor` is hidden and the textarea's computed cursor is `text`.
    Phone: no `.cursor`, and `html` doesn't hide the system cursor.
  - The contrast tests call `revealed()` before measuring.
- [ ] **Step 2: Fail.** **Step 3: Implement**; the cursor runs its own animation frames only while it is
  moving.
- [ ] **Step 4: Run** build, lap and look specs, axe — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Text fades up as its chapter arrives; a cursor for mice and trackpads"`

### Task 12: Phones open each chapter on the scene

**Files:**
- Modify: `src/lap/lap.css`
- Test: `e2e/lap.spec.ts`, `e2e/look.spec.ts`

*(Plan's call, answering Phase 2 question 1:)* on phones (the map-bar layout), every stop but the grid
begins with 45svh of scene before its panel, so each chapter arrives as a shot, then its words; the
phone scrim fades in over 3rem above the text and out over 3rem below it instead of a hard black block.
Deep links still land on the chapter's first line of scroll (the scene).

- [ ] **Step 1: Write the failing tests** (phone project)
  - "each chapter opens on the scene" — at every stop's start but the grid's, the panel's first text
    line is below 40% of the viewport height, and the canvas above it isn't covered by the scrim.
  - "the phone scrim fades at its edges" — the scrim's top 3rem is lighter than its middle.
  - The phone contrast and Tab tests pass unchanged.
- [ ] **Step 2: Fail.** **Step 3: Implement.** **Step 4: Run** build, lap and look specs — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "On phones, each chapter opens on the scene, then its words"`

### Task 13: Whole-branch gate, review and preview

- [ ] **Step 1:** `npx vitest run`; `npm run build`; `npm run budget`; then
  `npx playwright test --grep-invert "the greeting turns the name into each phrase"` — Expected: all
  pass; the budget is under 300 KB.
- [ ] **Step 2:** GPU time per frame at each tool's reading moment with its screen playing (q=med and
  q=high on this desktop, q=low at 412 × 915), against Phase 4b's numbers.
- [ ] **Step 3:** The fresh whole-branch review (executing-plans' Final Review), its fix pass, and the
  decision record `docs/superpowers/plans/2026-12-17-hot-lap-phase-5-decisions.md`.
- [ ] **Step 4:** The preview, in `docs/previews/phase-5/` (not committed): stills of each chapter at
  1440 × 900 and 412 × 915, the pit lane with a sheet open, the checker sheet, each screen mid-recording,
  the tower lit, a map-link cut (a three-frame strip), and the lap-tour video. Then the Phase 6 plan.
