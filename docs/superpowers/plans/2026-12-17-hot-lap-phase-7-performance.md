# Hot lap, Phase 7: performance and fallbacks — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the lap arrive honestly and hold its pace. A real loader counts the bytes of the chapter
the visitor lands on, and the scene appears whole behind it. Every chapter's models, photos and surfaces
load in lap order, with the visitor's own chapter first. A frame-time watchdog drops a quality tier on a
device that can't keep up, and offers the basic portfolio if even the low tier can't hold 30 fps. The
first frame stops waiting on shaders compiled one by one. Every fallback to the basic page is proven by a
test, and the budgets are measured and written down for the pull request.

**Architecture:**
- **What the lap loads:** a build-time size map of every file under `public/models`, `public/photos` and
  `public/textures` goes into the lap's HTML, the way the stills' sizes and the traffic totals already
  do. In the browser, a pure module turns the props, the photos and the surfaces into *parts*, each with
  its files, its bytes and the chapters it is seen in.
- **How it loads:** a pure queue (no three.js, tested in Node) loads parts two at a time. It starts with
  the parts seen in the start chapter (the first set) and then goes in lap order ahead of the visitor,
  re-ordering whenever their chapter changes. Loaders report real bytes from their progress events.
- **The loader:** the progress bar shows the first set's bytes. The canvas sits under a veil until the
  first set has settled, or for 3 s after the first frame at most, so a slow connection never trades a
  fast first frame for a long dark wait. Then the veil fades and the sound card appears.
- **The watchdog:** a pure decision module reads the intervals between drawn frames while the lap moves.
  The stage can change tier at runtime: pixel ratio, render scale, MSAA, and the passes the tier runs.
- **The first frame:** the world's and the look's shaders are compiled with `compileAsync` before it,
  in parallel where the browser allows.
- **The numbers:** measured by a local tool that drives Edge (or Chrome) with the real GPU on throttled
  phone-like and desktop profiles, plus Lighthouse, written to `docs/performance.md`.

**Tech Stack:** TypeScript, Vite, three.js (`compileAsync`, loader progress events), Vitest, Playwright
(with CDP for throttling), axe, the Chrome DevTools MCP's Lighthouse.

**Spec:** `docs/superpowers/specs/2026-12-15-hot-lap-3d-design.md`: 5.1 Entry, 6.1 Pages and the gate,
6.5 Quality tiers and debug flags, 8 Accessibility, 9 Budgets, 10 Testing.

**Already in place, from earlier phases:** the three tiers and their pixel-ratio caps (`src/lap/tier.ts`),
the tier chosen at boot (`chooseTier`), the gate's redirects (`src/lap/gate.ts`), the fallback when the
renderer can't start, and the recordings' frames loading per chapter (`src/lap/world/screens.ts`). This
phase adds what changes them at runtime and proves them.

## Global Constraints

- "A short loader (a real progress value from the assets of the first chapter, not a fake counter) then two buttons over the grid." (5.1; the buttons read "Start with sound / Start muted" by Phase 6's ruling)
- Tiers (6.5): low = "coarse pointer and small screen, or `?q=low`", pixel ratio cap 1, "no DoF, 4 bloom levels, fewer instances, render scale 0.75"; med = default, cap 1.5, "everything, moderate counts"; high = `?q=high`, cap 2.
- "A frame-time watchdog drops a tier after sustained slow frames, and offers the basic page if the low tier still can't hold 30 fps." (6.5)
- `?force3d` "skips the weak-device and no-WebGL2 checks in the gate (never reduced motion) … Gate tests run without it and check that each condition still sends visitors to `basic/`." (6.5)
- "Initial JavaScript under ~300 KB compressed … the budget is not raised without asking." (9) `npm run budget` stays green.
- "First frame under 3 s on a mid-range phone; 60 fps on desktop; at least 30 fps on a mid-range Android phone at the low tier. Measured with Chrome DevTools traces and Lighthouse, reported in the PR." (9)
- "'Weak device' for the gate: no WebGL2, or a renderer that can't create the float render targets the passes need. Phones get the low tier rather than the basic page unless the watchdog says otherwise." (9)
- "Reduced motion, no WebGL, weak devices and no JavaScript all reach the basic page." "Lighthouse accessibility ≥ 95 and axe passing on both pages." (8)
- Every visible or accessible word comes from `content.ts`. Every number stays in the HTML text.
- Nothing is published: measurements run on local builds. No new npm packages (Lighthouse comes from the Chrome DevTools MCP).
- Never on `main`, never pushed.

## Review Focus

1. **A slow or stalled connection on the first chapter.** One file that never answers must not hold
   the veil: it lifts 3 s after the first frame with whatever has arrived, the loader never claims more
   than arrived, and the text reads throughout. Task 5 tests this.
2. **A hitch read as a slow device.** One long frame (a texture upload, a garbage collection, a shader
   compile) must not drop a tier. The watchdog decides on the median of a full window of moving frames,
   and only from 2 s after the scene is ready. Task 6 tests this.
3. **A tier drop mid-scroll.** It must not leak GPU memory or lose the passes the new tier still runs
   (depth of field comes back at half size after a drop from high to med). Task 6 tests this.
4. **A deep link far into the lap on a slow phone.** `#paddock` must load the paddock's parts first,
   not the grid's gantry and every sector before them. Task 4 tests this.
5. **A lost GPU context after a tier drop.** The lap must restore at the tier it dropped to, not the one
   it booted with. Task 6 tests this.

## Measured while planning (the baseline Task 1 records properly)

Edge with the RTX 4070 (ANGLE D3D11), the build at `6cfd870`, cold cache:

| Profile | First contentful paint | First frame | Everything loaded | While scrolling |
|---|---|---|---|---|
| Pixel 7, CPU ×4, slow 4G | 1.04 s | **3.12 s** | 22.9 s | 26.9 drawn/s (low tier, capped at 30) |
| 1440×900, no throttling | 0.12 s | 0.80 s | 1.8 s | 132.8 drawn/s |

A CPU profile of the phone-like first frame (no network throttling) showed:
- **Building the world:** 0.7 s, mostly sampling the curve and the dressing's clearance search.
- **The first draw:** 0.8 s, of which 0.53 s is the main thread blocked compiling and linking shaders
  one at a time (`getUniforms` → `getProgramParameter`).

---

### Task 1: The measuring tool and the baseline

**Files:**
- Create: `tools/perf.mjs`, `tools/perf-stats.mjs`
- Create: `docs/performance.md`
- Test: `tests/perf-stats.test.ts`

**Interfaces:**
- Produces: `summarize(intervalsMs: number[]): { frames: number; fps: number; p50: number; p95: number }` in `tools/perf-stats.mjs`. Intervals are between consecutive drawn frames; `fps = 1000 / mean`; percentiles use nearest rank; an empty list gives zeros.
- Produces: `node tools/perf.mjs <baseURL> <out.json> [--channel msedge|chrome]`. For each profile it writes `{ profile, renderer, fcp, firstFrame, ready, kb, scroll: summarize(...) }`.

- [ ] **Step 1: Write the failing test** `tests/perf-stats.test.ts`:
  - "summarizes steady frames": `summarize([16, 17, 16, 17])` → `fps` close to 60.6 (1 decimal), `p50` 16, `p95` 17, `frames` 4.
  - "a hitch shows in p95, not p50": `summarize([...Array(19).fill(16), 200])` → `p50` 16, `p95` 16, `frames` 20. With `[...Array(18).fill(16), 200, 200]` → `p95` 200.
  - "nothing drawn gives zeros": `summarize([])` → `{ frames: 0, fps: 0, p50: 0, p95: 0 }`.
- [ ] **Step 2:** `npx vitest run tests/perf-stats.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `summarize`.** Then implement `tools/perf.mjs`:
  - Launch the `msedge` channel (or `chrome`) with `--use-angle=d3d11 --ignore-gpu-blocklist`, so the real GPU draws.
  - Run four profiles, each in a fresh context with a cold cache, at `<base>/?perf` (no `force3d`, so the real gate runs):
    - `phone-slow`: Pixel 7, CPU ×4 (`Emulation.setCPUThrottlingRate`), 150 ms latency, 1.6 Mbps down, 750 Kbps up (Lighthouse's mobile throttling);
    - `phone`: Pixel 7, CPU ×4, no network throttling;
    - `desktop-med`: 1440×900, no throttling;
    - `desktop-high`: the same with `&q=high`.
  - Read `fcp` from the paint entry and `firstFrame` from the `lap:first-frame` mark. `ready` is the `lap:scene-ready` mark when there is one (from Task 5), otherwise when `__lap.props`, `photos` and `surfaces` have all settled. `kb` sums CDP `Network.loadingFinished` `encodedDataLength` up to `ready`.
  - Scroll steadily for 6 s, driven in the page: `scrollBy` in each animation frame at 0.6 screen heights a second. An init script records `performance.now()` at each animation frame where `__lap.frames` has grown; `scroll` is `summarize` of those intervals.
  - A redirect to `basic.html` is reported as `{ profile, basic: true }`.
- [ ] **Step 4:** `npx vitest run tests/perf-stats.test.ts`. Expected: PASS. Then `npm run build`, serve `dist` with `npx vite preview --port 4176 --strictPort` (a server this task starts and stops), and run `node tools/perf.mjs http://localhost:4176 .superpowers/perf-before.json`. Expected: four profiles. `phone-slow` `firstFrame` is near the planning baseline (3.1 s ± 0.4).
- [ ] **Step 5:** Write `docs/performance.md`: how it's measured (the tool, the profiles, the GPU, that a desktop CPU slowed 4× stands in for a mid-range phone and its GPU does not), then a "Before Phase 7" table from the JSON. Commit `tools/perf.mjs tools/perf-stats.mjs tests/perf-stats.test.ts docs/performance.md`.

### Task 2: The first frame waits for no shader

**Files:**
- Modify: `src/lap/look/post.ts` (`compile`), `src/lap/stage.ts` (`compileAll`), `src/lap/main.ts`
- Conditional, Step 6: `src/lap/world/dressing.ts`
- Test: `e2e/lap.spec.ts` (group "the running lap"), and `tests/lap-dressing.test.ts` only if Step 6 runs

**Interfaces:**
- Produces: `Post.compile(scene: Scene, camera: Camera): Promise<void>`. It compiles every material the chain draws with (bloom's levels, the composite, the lazy passes already added) for its full-screen triangle, plus `scene` into `post.target`. Each is compiled with the render target it draws into set, because three.js keys a program by its target's colour space and tone mapping; compiled against the wrong target, the program is built again at the first draw.
- Produces: `Stage.compileAll(): Promise<void>`, which is `post.compile(scene, camera)`. It settles at once while the context is lost and never rejects (a failure warns and the first frame compiles as before).
- Produces: `__lap.firstCompiles: number`, the programs created while drawing the first frame (−1 until it is drawn).

- [ ] **Step 1: Write the failing test** "the first frame compiles no shader": `goto(LAP)`, `running(page)`, then `expect(await page.evaluate(() => window.__lap!.firstCompiles)).toBe(0)`. Repeat at `/?force3d&q=med&still`.
- [ ] **Step 2:** `npm run build && npx playwright test e2e/lap.spec.ts -g "compiles no shader"`. Expected: FAIL with a count above 0.
- [ ] **Step 3: Implement.**
  - In `boot()`, after the world joins the scene and the camera is posed at the start, call `stage.compileAll()`. The first `requestAnimationFrame(frame)` waits on it.
  - `firstCompiles` counts `renderer.info.programs` before and after the first `stage.render`, as `surfaceCompiles` does.
- [ ] **Step 4:** Rerun the test. Expected: PASS. Then run the whole `e2e/lap.spec.ts` and `e2e/look.spec.ts`. Expected: no new failures.
- [ ] **Step 5:** `node tools/perf.mjs http://localhost:4176 .superpowers/perf-compile.json` after rebuilding. Record `phone-slow` and `phone` `firstFrame` in the ledger.
- [ ] **Step 6 (only if `phone-slow` `firstFrame` is still above 2.8 s):** make the dressing's clearance search cheaper without changing its result.
  - **The failing test** in `tests/lap-dressing.test.ts`, "the layout is the same as before": a hash (FNV-1a over every spot's position, yaw and scale, rounded to 1e-6) of `layout(1)` and `layout(0.45)` equals the values computed by running the current code once and written into the test. Because this test pins existing behaviour, it passes before the change; it fails the moment the rewrite changes a single spot.
  - **The change:** `PointGrid` keys its cells by the integer `i * 65536 + j` (cells offset to stay positive), stores each cell as a flat `Float64Array` of x, y, z, and `near` fills a reused array instead of yielding from a generator.
  - Rerun the test (PASS) and the perf tool, and ledger the new `firstFrame`.
- [ ] **Step 7: Commit** (`src/lap/look/post.ts src/lap/stage.ts src/lap/main.ts e2e/lap.spec.ts`, plus the dressing files if Step 6 ran).

### Task 3: What the lap loads, by chapter

**Files:**
- Create: `src/build/asset-sizes.ts` (Node only: imported by `vite.config.ts` and tests, never by the browser)
- Modify: `vite.config.ts`, `src/lap/render.ts` (`setAssetSizes`, the `lap-sizes` script)
- Create: `src/lap/loading/parts.ts`
- Test: `tests/lap-asset-sizes.test.ts`, `tests/lap-parts.test.ts`, `tests/lap-render.test.ts`

**Interfaces:**
- Produces: `assetSizes(publicDir = "public"): Record<string, number>`. It maps every file under `models/`, `photos/` (`.ktx2` only) and `textures/` to its size in bytes, with paths relative to `publicDir`, forward slashes, sorted.
- Produces: `setAssetSizes(s: Record<string, number>)` in `render.ts`. `renderLapBody()` then writes `<script type="application/json" id="lap-sizes">…</script>` right after `#gl`, with `<` escaped as `<`.
- Produces: `type Part = { id: string; kind: "prop" | "photo" | "surfaces"; files: string[]; chapters: number[]; bytes: number }`.
- Produces: `chapterNear(pos: Vec3): number`. It samples `PATH` at 1,001 evenly spaced t and gives `chapterAt(t).index` of the sample nearest in the ground plane.
- Produces: `lapParts(input: { photos: { id: string; file: string; at: Vec3 }[]; sizes: Record<string, number> }): Part[]`. The parts, in this order:
  - **Props:** one part per `PROPS` file, id `prop:<name>`, files `["models/<file>"]`. Its chapters are the sorted, distinct indexes of the stops of the `LANDMARKS` whose kind it serves. `COVER` (id `prop:car-cover`) gets `[chapterNear(coverSpot().position)]`.
  - **Photos:** one part per photo, id `photo:<id>`, files `["photos/<file>"]`, chapters `[chapterNear(at)]`.
  - **`surfaces:lap`:** files `textures/asphalt_track-{color,normal,rough}.ktx2`, `textures/brushed_concrete-*`, `textures/forest_ground_04-*`, `textures/moonless_golf.hdr`; chapters `0…6`.
  - **`surfaces:pit`:** files `textures/asphalt_pit_lane-{color,normal,rough}.ktx2`; chapters `[4]`.
  - A part's `bytes` is the sum of its files' sizes; a missing size counts 0.
- Produces: `readSizes(doc: Document): Record<string, number>`. It parses `#lap-sizes`, and gives `{}` when it is missing or malformed.

- [ ] **Step 1: Write the failing tests.**
  - `tests/lap-asset-sizes.test.ts`, "every model, photo and texture with its size": the keys equal the walked file list of `public/models`, `public/photos/*.ktx2` and `public/textures`. Each value equals `statSync(file).size`. `"models/gantry.glb"` is `50300`.
  - `tests/lap-parts.test.ts`:
    - "each prop where its landmarks are": gantry `[0, 6]`; screen `[1, 2]`; tower `[2]`; bridge `[3]`; garage `[4]`; paddock `[5]`; car-cover `[5]` (planning computed the cover's nearest camera point at t 0.904, chapter 5).
    - "every file in exactly one part": with the real `assetSizes()`, and photos read from `public/photos/photos.json` with any `at`, the flattened `files` equal the size map's keys once each.
    - "a part weighs its files": `surfaces:pit` `bytes` equals the sum of the three pit-lane sizes. A missing size counts 0.
    - "the surfaces are seen everywhere, the pit lane's only there": `surfaces:lap` `[0,1,2,3,4,5,6]`, `surfaces:pit` `[4]`.
  - `tests/lap-render.test.ts`, "the lap carries its assets' sizes": after `setAssetSizes({ "models/a.glb": 5 })`, the body contains `<script type="application/json" id="lap-sizes">{"models/a.glb":5}</script>`. A key containing `</script>` comes out escaped.
- [ ] **Step 2:** `npx vitest run tests/lap-asset-sizes.test.ts tests/lap-parts.test.ts tests/lap-render.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** the three modules, and `setAssetSizes(assetSizes())` in the `story()` plugin next to `setTotals`.
- [ ] **Step 4:** Rerun the tests. Expected: PASS. `npm run build`. Expected: exit 0, and `dist/index.html` contains `id="lap-sizes"`.
- [ ] **Step 5: Commit.**

### Task 4: Loading by chapter, in real bytes

**Files:**
- Create: `src/lap/loading/queue.ts`
- Modify: `src/lap/world/props.ts`, `src/lap/world/photos.ts`, `src/lap/world/surfaces.ts`, `src/lap/main.ts`
- Create: `src/lap/loading/ktx2.ts` (one KTX2 loader for the page)
- Test: `tests/lap-queue.test.ts`, `e2e/load.spec.ts` (new), and the existing props, photos and surfaces unit tests

**Interfaces:**
- Consumes: `Part`, `lapParts`, `readSizes` (Task 3).
- Produces: `priority(parts: Part[], chapter: number, chapters = 7): Part[]`. First the parts seen in `chapter`, then those first seen at `chapter + 1`, `+ 2`, … wrapping past 6 to 0. "First seen at c" means the smallest chapter of the part's chapters at or after c, wrapped. Ties keep input order.
- Produces: `createQueue(opts: { parts: Part[]; start: number; concurrency?: number; load(part: Part, bytes: (n: number) => void): Promise<boolean> }): Queue`, with:
  - `focus(chapter: number): void`, which re-orders the waiting parts with `priority`;
  - `progress(): { first: number; done: number; total: number }`, where `first` is 0–1 of the first set's bytes;
  - `first: Promise<void>`, resolved once every part seen in `start` has settled;
  - `drained: Promise<void>`;
  - `state(): Record<string, "waiting" | "loading" | "loaded" | "failed">`.
- Queue rules:
  - Concurrency defaults to 2.
  - The `bytes` callback reports new bytes since the last call; a part's counted bytes are capped at its `bytes`.
  - A part that settles counts its full `bytes`, loaded or failed. A `load` that rejects counts as failed.
  - The first set with no parts resolves `first` at once.
- Produces:
  - `PropLoad = (url: string, onProgress?: (e: ProgressEvent) => void) => Promise<Object3D>`.
  - `loadProps(world, base, load?, prepare?, only?: readonly string[])` loads only the files in `only` (all when omitted).
  - `createPhotoPlacer(renderer, slots, base, loader?)` gives `{ manifest(): Promise<PhotoEntry[]>; place(entry, onProgress?): Promise<boolean> }`.
  - `loadSurfaces(renderer, world, base, compile, which: "lap" | "pit", onProgress?)`, where "lap" carries the sky.
  - `sharedKtx2(renderer): KTX2Loader` and `releaseKtx2(): void`, which disposes it once the queue drains.
- Produces: `__lap.parts(): Record<string, "waiting" | "loading" | "loaded" | "failed">`. `__lap.props`, `photos` and `surfaces` keep their meanings and settle once all their parts have.

- [ ] **Step 1: Write the failing tests.**
  - `tests/lap-queue.test.ts`, with fake parts and loads resolved by hand:
    - "the start chapter's parts first, then ahead in lap order": for `priority` from 0 and from 5, give the exact expected ids. From 5: chapter-5 parts, then 6, then 0 (`surfaces:lap` is already in 5's set), 1, 2, 3, 4.
    - "two at a time": after `createQueue` only 2 loads have started; resolving one starts the next.
    - "focus re-orders what waits": `focus(3)` before any slot frees, so the next started part is a chapter-3 part.
    - "progress counts real bytes": reporting 300 of a 1,000-byte first-set part gives `first` 0.3; over-reporting is capped; on settling, the full size counts.
    - "a failure settles": a rejecting load ends `failed`, and `first` still resolves.
    - "first resolves before the rest": with parts in chapters 0 and 3 and start 0, `first` resolves while the chapter-3 part is still waiting.
  - `e2e/load.spec.ts`:
    - "a deep link loads its chapter first": record request URLs; `goto("/?force3d&q=low&still#paddock")`. `paddock.glb` and `car-cover.glb` are requested before `bridge.glb`, `tower.glb` and `screen.glb`. `asphalt_track-color.ktx2` comes before `asphalt_pit_lane-color.ktx2`.
    - "the whole lap still arrives": at `LAP`, `__lap.props` `"loaded"`, `photos` 8 and `surfaces` `"loaded"`, polled with a 60 s timeout. Every value of `__lap.parts()` is `"loaded"`.
- [ ] **Step 2:** Run the unit test (FAIL: module missing), then `npm run build && npx playwright test e2e/load.spec.ts` (FAIL: the deep-link order, since the chain loads every prop at once).
- [ ] **Step 3: Implement.**
  - **The queue**, pure.
  - **The loaders:**
    - progress events go through as bytes;
    - photos and surfaces share `sharedKtx2`, released when the queue drains;
    - the existing unit tests for props, photos and surfaces keep passing with defaults that load everything.
  - **`main.ts`, after the first frame:**
    1. fetch the photo manifest, then build the parts from `readSizes(document)`, each photo's slot position (`world.slots`) and the props;
    2. `createQueue({ start: chapterAt(progress.target).index, ... })`, calling `queue.focus` whenever `debug.chapter` changes;
    3. each part's `load` calls the matching loader with `only` / the entry / `which`;
    4. when `queue.first` resolves, load the depth-of-field and streaks chunks, then the screens.
  - The old `loadPropsLater` → photos → surfaces → screens chain goes.
- [ ] **Step 4:** Rerun both. Expected: PASS. Then the whole of `e2e/lap.spec.ts` and `e2e/look.spec.ts`. Expected: no new failures (the props, photos and surfaces tests wait on the same debug values).
- [ ] **Step 5: Commit.**

### Task 5: The loader and the veil

**Files:**
- Modify: `src/content.ts` (`lap.loading`), `src/lap/render.ts`, `src/lap/lap.css`
- Create: `src/lap/loading/loader.ts`
- Modify: `src/lap/main.ts`, `src/lap/sound/switch.ts` (the card waits for the loader)
- Modify: `tools/lap-tour.mjs`, `tools/look-strip.mjs`, `tools/look-life.mjs`, `tools/sound-tour.mjs`, `tools/perf.mjs` (wait for `html[data-scene=ready]`)
- Test: `tests/lap-render.test.ts`, `e2e/load.spec.ts`, `e2e/sound.spec.ts`

**Interfaces:**
- Produces: `lap.loading = "Loading the lap"` in `content.ts`.
- Produces, in `renderLapBody()`:
  - inside the header, before `[data-entry]`: `<div class="loader" data-loader role="progressbar" aria-label="Loading the lap" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span class="loader-bar"></span><span class="loader-value" aria-hidden="true">0%</span></div>`;
  - right after `#gl`: `<div class="veil" data-veil aria-hidden="true"></div>`.
- Produces: `mountLoader(doc: Document, opts: { progress(): number; settled: Promise<void>; firstFrame: Promise<void>; capMs?: number }): { ready: Promise<void> }`, with `capMs` defaulting to 3000.
  - Each animation frame it sets `aria-valuenow` and the visible percentage to `Math.floor(progress() * 100)`, and the bar's scale.
  - `ready` resolves at `settled` or at `capMs` after `firstFrame`, whichever comes first. Then:
    - the value shows what arrived: 100 when the first set settled, its real value when the cap won (it never jumps to 100);
    - `html.dataset.scene` becomes `"ready"` (it is `"loading"` from mount);
    - the `lap:scene-ready` mark is set;
    - the veil fades over 0.6 s on the site's easing curve, and then the loader is hidden.
  - The lap passes `settled: queue.first` and `firstFrame`, resolved when the first frame is drawn (where `html[data-lap=running]` is set).
- Produces: `mountSound(doc, { tier, load, ask })`, where `ask: Promise<void>` holds a first visit's card hidden until it resolves.
- Produces: `__lap.scene: "loading" | "ready"`.
- Veil and loader styling:
  - The veil is the page's background colour, fully opaque. It sits above the canvas and below every panel and the HUD.
  - The loader is a 2 px track the width of the card, with a lime bar and the percentage in tabular figures, in the card's place.

- [ ] **Step 1: Write the failing tests.**
  - `tests/lap-render.test.ts`, "the loader and the veil": the body contains the loader with `role="progressbar"`, `aria-label` `lap.loading` and `aria-valuenow="0"`, placed before `data-entry`, and the veil with `aria-hidden="true"` placed after `id="gl"`.
  - `e2e/load.spec.ts`:
    - "the loader counts what arrives": route `**/asphalt_track-color.ktx2` to wait until the test releases it. While held, checked as soon as `running` passes and released straight after, well inside the 3 s cap:
      - `aria-valuenow` polls to a value between 1 and 99;
      - `html` has `data-scene="loading"`;
      - the veil's computed opacity is 1.

      After release: `aria-valuenow` is `"100"`, `data-scene="ready"`, the veil's opacity polls to 0, and the loader is hidden.
    - "a file that fails still lets the scene in": abort `**/gantry.glb`. `data-scene` polls to `"ready"` within 20 s, and `__lap.boxes()` still shows the grid's box.
    - "the veil lifts 3 s after the first frame whatever is missing": route `**/asphalt_track-color.ktx2` never to answer. `data-scene` is `"loading"` 2 s after `running` and `"ready"` by 5 s after; then `aria-valuenow` is below 100.
    - "the text reads while loading": with the asset held, `#grid h1` is visible, and axe passes (`expect(await axe(page)).toEqual([])`).
  - `e2e/sound.spec.ts`, "the card comes after the loader": first visit, asset held. `[data-entry]` is hidden as soon as `running` passes; released straight after, the card is visible once `data-scene` is `"ready"`.
- [ ] **Step 2:** Run them. Expected: FAIL (no loader, no veil, no `data-scene`).
- [ ] **Step 3: Implement** them; in the tools, wait for `html[data-scene=ready]` before the first shot or recording.
- [ ] **Step 4:** Rerun, then the whole of `e2e/sound.spec.ts`, `e2e/lap.spec.ts` and `e2e/look.spec.ts`. Expected: PASS. Sound tests that need the card wait for it (its visibility check auto-waits; raise to 20 s where the software renderer needs it).
- [ ] **Step 5: Commit.**

### Task 6: The watchdog

**Files:**
- Create: `src/lap/watchdog.ts`
- Modify: `src/lap/flags.ts` (`watchdog`), `src/lap/stage.ts` (`setTier`, `post` as a getter), `src/lap/main.ts`
- Modify: `src/content.ts` (`lap.slow`), `src/lap/render.ts`, `src/lap/lap.css`
- Test: `tests/lap-watchdog.test.ts`, `tests/lap-flags.test.ts`, `tests/lap-render.test.ts`, `e2e/load.spec.ts`

**Interfaces:**
- Produces: `createWatchdog(tier: Tier): { sample(intervalMs: number): "keep" | { drop: Tier } | "offer"; readonly tier: Tier }`. The rules:
  - It reads the intervals between consecutive drawn frames while the lap moves. An interval over 250 ms is a pause, not a frame, and is ignored.
  - It decides only on a full window of the last 60 intervals, by their median, and empties the window after each decision.
  - **On high or med:** a median over 1000/45 ms (22.2) drops one tier (high → med, med → low).
  - **On low:** a median over 36 ms (the low tier can't hold 30 fps) gives `"offer"` once; every sample after that is `"keep"`.
  - It never raises a tier.
- Produces: `Flags.watchdog?: true | number`. `?watchdog` gives `true`; `?watchdog=40` gives 40, meaning each interval counts as at least 40 ms (for tests and demos).
- When the watchdog runs:
  - It is active when the tier was chosen automatically (no `?q`) and there is no `?force3d`, or whenever `?watchdog` is given.
  - It samples from 2 s after `data-scene` is ready, only while the tab shows, and only between two consecutive drawn frames that both moved.
- Produces: `Stage.setTier(tier: Tier, fx: FxName[]): void`. It sets the new pixel ratio and render scale, rebuilds the look's chain at the new tier (disposing the old chain's targets and materials), resizes, starts `compileAll()` for the new chain, and marks the stage stale. `stage.post` becomes a getter. A context restored after a drop rebuilds at the stage's current tier.
- Produces: `LapDebug.tier: Tier`, the tier the lap draws at now.
- `main.ts` on a drop:
  - `tier` and `fx = fxFor(tier, flags.fx)` change, and the frame gate is rebuilt for the new tier;
  - the depth of field and streaks are added again if the new tier runs them (the chunks are already loaded);
  - the scenery's density stays as loaded (ruling: instancing makes those trees and motes cheap; the pixel ratio, render scale, MSAA and passes carry the saving);
- Produces: `lap.slow = { note: "The 3D lap is running slowly on this device.", basic: "Open the basic portfolio", stay: "Stay on the lap" }`, rendered hidden in the header: `<div class="slow" data-slow role="status" hidden><p>…note…</p><a href="basic.html">…basic…</a><button type="button" data-stay>…stay…</button></div>`.
- On `"offer"`:
  - the notice shows, unless `sessionStorage["lap-slow"]` is `"seen"`;
  - its link's `href` becomes `basic.html` plus the current chapter's hash;
  - focus does not move;
  - "Stay on the lap" hides it, and showing it at all sets `"seen"`.

- [ ] **Step 1: Write the failing tests.**
  - `tests/lap-watchdog.test.ts`:
    - "a steady 60 fps keeps the tier": 200 samples of 16.7 on high → every result `"keep"`.
    - "sustained slow frames drop one tier at a time": 60 × 30 ms on high → the 60th gives `{ drop: "med" }`. The next 59 give `"keep"`, and the 60th after them `{ drop: "low" }`.
    - "the low tier holding 30 fps is fine": 120 × 33.4 on low → `"keep"`.
    - "the low tier failing 30 fps offers the basic page once": 60 × 50 on low → `"offer"` at the 60th, then 200 more give `"keep"`.
    - "a hitch is not a slow device": 59 × 16.7 and one 240 → `"keep"`.
    - "a pause is not a frame": samples of 300 are ignored (the window doesn't fill).
  - `tests/lap-flags.test.ts`: `?watchdog` → `true`; `?watchdog=40` → 40; `?watchdog=x` → `true`; absent → `undefined`.
  - `tests/lap-render.test.ts`: the slow notice is hidden, `role="status"`, and holds the three strings from `lap.slow`.
  - `e2e/load.spec.ts` (desktop project unless noted), with `const AUTO = "/?force3d&still&watchdog"` and a helper `drive(page, seconds)` that scrolls 0.5 screen heights a second in the page:
    - "a struggling device drops to the low tier": `AUTO + "=40"`, after `data-scene` is ready, `drive(page, 6)`. Then:
      - `__lap.tier` polls to `"low"`;
      - `__lap.look().passes` contains none of `dof`, `streaks` or `dirt`;
      - the canvas's drawing-buffer width equals `round(clientWidth × min(devicePixelRatio, 1) × 0.75)` within 1 px.
    - "a drop from high keeps the depth of field, at half size": `AUTO + "=30&q=high"` → `__lap.tier` polls to `"med"` and `passes` still includes `dof`.
    - "the low tier failing offers the basic page" (both projects): `AUTO + "=60"`, drive until `[data-slow]` is visible (30 s).
      - Its link's `href` ends `basic.html#<the current chapter id>`, and focus is still on `body`.
      - axe passes.
      - "Stay on the lap" hides it, and a reload in the same tab doesn't show it again after another 30 s of driving.
    - "without the flag, tests are left alone": `/?force3d&still` and `drive(page, 6)` → `__lap.tier` stays `"med"`.
    - "a drop leaks nothing": `__lap.info()` geometries and textures after the drop and a return to the grid are ≤ their values before the drop plus the new chain's targets (assert the textures difference ≤ 0 after the old chain is disposed: the low chain has fewer targets).
    - "a lost context restores at the dropped tier": after the drop, lose and restore the context (`WEBGL_lose_context`), then `__lap.tier` is `"low"` and the drawing-buffer width matches the low tier.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement** the watchdog, the flag, `setTier`, the notice and the wiring.
- [ ] **Step 4:** Rerun, then the whole of `e2e/lap.spec.ts`, `e2e/look.spec.ts` and `e2e/sound.spec.ts`. Expected: PASS (they pass `force3d` and no `watchdog`, so nothing changes for them).
- [ ] **Step 5: Commit.**

### Task 7: Every way to the basic page, proven

**Files:**
- Test: `e2e/lap.spec.ts` (group "the gate")

These tests pin code that already exists (`gate.ts`, `createStage`'s catch). They are expected to pass on first run. A failure is a finding, fixed in `gate.ts` or `main.ts` with the test kept.

- [ ] **Step 1: Write the tests.**
  - "no WebGL2 goes to the basic page, keeping the place": an init script makes `HTMLCanvasElement.prototype.getContext` return `null` for `"webgl2"`. `goto("/#paddock")` → URL ends `basic.html#paddock`.
  - "no float render targets go to the basic page": an init script makes `WebGL2RenderingContext.prototype.getExtension` return `null` for `EXT_color_buffer_float` and `EXT_color_buffer_half_float`. `goto("/")` → `basic.html`.
  - "a renderer that can't start goes to the basic page": with `/?force3d#scam-detection` (past the gate), an init script makes `getContext("webgl2")` throw for the canvas with id `gl` → URL ends `basic.html#scam-detection`.
  - "force3d never overrides reduced motion": a reduced-motion context and `/?force3d` → `basic.html`.
- [ ] **Step 2:** `npx playwright test e2e/lap.spec.ts -g "the gate"`. Expected: PASS, with every test in the group.
- [ ] **Step 3: Commit.**

### Task 8: Measure, review, record, preview

- [ ] **Step 1: The gate.**
  - `npx vitest run`: all pass.
  - `npm run build`: exit 0.
  - `npm run budget`: under 300 KB (record the figure).
  - `npx playwright test --grep-invert "the greeting turns the name into each phrase"`: all pass. Read the full summary.
- [ ] **Step 2: The numbers.**
  - Run `node tools/perf.mjs http://localhost:4176 .superpowers/perf-after.json` on the final build.
  - Use the Chrome DevTools MCP's `lighthouse_audit` (mobile and desktop) for `/` and `/basic.html`, served locally. Record accessibility (≥ 95 required on both), performance and best practices.
  - Add an "After Phase 7" table to `docs/performance.md` with first contentful paint, first frame, scene ready, KB to ready, scrolling fps / p50 / p95 per profile, and the Lighthouse scores.
  - Give a verdict on each budget in spec 9. Name what the profiles can't stand in for: a real mid-range Android GPU.
- [ ] **Step 3: The fresh whole-branch review** (opus), with this plan's Review Focus. Then one fix pass for the Critical and Important findings, each RED→GREEN, and the gate again.
- [ ] **Step 4: Previews** in `docs/previews/phase-7/` (untracked):
  - stills of the loader at about half and of the scene ready, phone and desktop;
  - the slow notice, phone and desktop;
  - a recording of the phone-slow load from the address to the scene ready.
- [ ] **Step 5: The decision record** (`docs/superpowers/plans/2026-12-17-hot-lap-phase-7-decisions.md`): rulings, the review's fixes, deferred minors and the measurements. Commit it, then delete this plan's workspace.
- [ ] **Step 6: Check-in:**
  - send the previews and the numbers;
  - offer a real-phone check: serving the build on the home network (`npx vite preview --host`) so Luvneet opens it on their own phone with `?perf` (nothing is published);
  - then the README and the pull request.
