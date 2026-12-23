# Hot lap, Phase 4b: life, atmosphere, real surfaces, seamless chapters — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Answer Luvneet's Phase 4 notes: the lap looks "too static and smooth" (uncanny), and the chapter
changes aren't seamless like the reference's.

**Architecture:** The lap keeps one fixed canvas and the hand-written pass chain. It gains an ambient clock
that draws at 30 fps at rest (grain, lens drift, camera breathing, drifting dust and mist, moving clouds,
twinkling stars, a few flickering lamps); grades that blend from chapter centre to chapter centre and carry
the air (fog distance, mist, dust, drizzle, clouds, lamp colour, bloom, wetness, flash colour), not just
colour; and photo-scanned CC0 surfaces (Poly Haven) loaded after the first frame, with a rubbered-in racing
line, wet patches that catch the nearest floodlights, and a night HDRI for reflections.

**Tech Stack:** three.js 0.187 (KTX2Loader, HDRLoader, PMREMGenerator, onBeforeCompile), Vite, Vitest,
Playwright; sharp and KTX-Software's `ktx` for the textures; Blender (background, factory settings) to
shrink the HDRI.

**Spec:** `docs/superpowers/specs/2026-12-15-hot-lap-3d-design.md`, as amended by the Phase 4 check-in
(2026-12-17). Luvneet's notes: "It looks too static and "smooth", making it fall in the uncanny valley …
there are no gradients between chapters, https://ysuriadesign.co/ does his chapter switches so seamlessly."
Approved reply ("Yes, build it"): fixes 1–4 below, and downloading five Poly Haven assets. Fix 5
(Higgsfield props) waits for the full connector.

## Global Constraints

- Ground rules hold: facts only, original (no reference assets), work on `redesign-3d`, never push or merge.
- Every shipped asset's licence in the README's Credits; Poly Haven assets are CC0.
- Initial JS under 300 KB gzip (`npm run budget`); the textures and the HDRI load after the first frame.
- The page still reads fully without the canvas; reduced motion still goes to the basic page.
- Low tier: every frame capped at 30 fps. Other tiers: full refresh rate while moving, 30 fps at rest.
- Nothing ambient draws in a hidden tab, or with `?still` (for stable stills and comparisons).
- Chapter fog never reaches past 240 m (the culling distance stays `FOG.far`).

## Review Focus

1. A reader parked on a chapter: the page keeps drawing at 30 fps; it must not climb to the refresh rate,
   and must stop in a hidden tab. (Task 2 tests both.)
2. Contrast over the busier frames: mist and dust behind the text must not drop the text below its
   thresholds. (The existing contrast test runs live; Task 4 reruns it.)
3. The textures or the HDRI failing to load: the lap keeps its generated asphalt and draws on. (Task 5.)
4. A GPU context loss and restore after the surfaces load: textures and the environment come back. (Task 5
   extends the context-loss test.)
5. `?still` must give byte-identical consecutive frames with `?fx=none`, or previews and tests drift.

---

### Task 1: The Poly Haven textures and night sky, compressed and credited

**Files:** Create `tools/textures.mjs`, `tools/textures.d.mts`; modify `package.json` (script `textures`),
`README.md` (Credits), `tests/assets.test.ts`; output `public/textures/`.

- [ ] Test: `public/textures/` is in the credits' folder list; the Credits name Poly Haven and CC0; every
  file in `public/textures/` is one of `TEXTURES` × `{color,normal,rough}.ktx2` or `night.hdr`; the folder
  stays under 3 MB.
- [ ] Run, expect FAIL (no folder).
- [ ] `tools/textures.mjs` exports `TEXTURES = [{ id: "asphalt_track", size: 1024 }, { id: "asphalt_pit_lane",
  size: 1024 }, { id: "brushed_concrete", size: 512 }, { id: "forest_ground_04", size: 512 }]` and
  `HDRI = { id: "moonless_golf", width: 256, height: 128 }`. It reads each asset's file list from
  `https://api.polyhaven.com/files/<id>`, fetches the 1k `Diffuse`, `nor_gl` and `Rough` JPGs and the 1k HDR
  into a temp folder, resizes with sharp, and encodes with `ktx create … --generate-mipmap`: colour
  `R8G8B8A8_SRGB` BasisLZ; roughness `R8G8B8A8_UNORM` BasisLZ; normals `R8G8B8A8_UNORM` UASTC + zstd 18.
  The HDR is shrunk to 256×128 by Blender in the background (`--factory-startup`) and saved as Radiance HDR.
- [ ] `npm run textures`; tests pass; commit.

### Task 2: Constant life

**Files:** Create `src/lap/ambient.ts`, `tests/lap-ambient.test.ts`; modify `src/lap/flags.ts` (`still`),
`src/lap/main.ts`, `src/lap/look/post.ts` (`LookFrame.time`), `src/lap/look/composite.ts` (`uTime` lens
drift), `e2e/lap.spec.ts`, `e2e/look.spec.ts`.

**Interfaces — produces:** `AMBIENT_FPS = 30`; `frameGate(tier: Tier): (now: number, want: "motion" |
"ambient") => boolean`; `breath(time: number): { x: number; y: number }`; `Flags.still: boolean`;
`LookFrame.time: number`; `LapDebug.time: number`.

- [ ] Unit tests: the gate grants every motion frame on med and high, at most 30 a second on low, and at
  most 30 ambient frames a second on every tier; `breath` stays within ±0.12 on each axis, moves less than
  0.004 between frames 1/60 s apart, and spans at least 0.05 over 20 s; `?still` parses.
- [ ] e2e (replacing "draws only when something moves"): at rest, frames advance; over a second, never more
  than 33; with `&still` they don't advance at rest. With `?fx=none` two frames at rest differ, and with
  `?fx=none&still` they're identical. In a tab reported hidden (`visibilitychange`), frames stop.
- [ ] e2e: "grain is fine, and still at rest" becomes "grain is fine, and alive at rest"; the warp test's
  last check becomes "the warp stays at 0 at rest".
- [ ] Implement: `time` advances unless `still`; the loop asks the gate for "motion" when anything moved
  (or stale, or warping), else "ambient" unless `still` or `document.hidden`; the camera's lean is the
  pointer sway plus `breath(time)`; the composite drifts its UVs by `LENS_DRIFT = 0.0012` with `uTime`.
- [ ] Tests pass; commit.

### Task 3: Chapters that blend centre to centre, with more than colour

**Files:** Modify `src/lap/look/grade.ts`, `src/lap/look/composite.ts`, `src/lap/look/post.ts`,
`src/lap/world/index.ts`, `src/lap/world/dressing.ts`, `src/lap/main.ts`, `tests/lap-grade.test.ts`.

**Interfaces — produces:** `Grade` gains `bloom: number`, `lamp: Vec3`, `flash: Vec3`,
`air: { mist: number; dust: number; fall: number; clouds: number; wet: number }`, and per-chapter fog
`near`/`far`; `World.mood(g: Grade, time: number): void` (lamp colour now; Task 4 and 5 add to it).

- [ ] Unit tests: at each chapter's centre the grade is that chapter's own; between two centres it moves
  monotonically from one to the next with no jump anywhere on the lap (sampled every 0.0005); on a chapter
  line `blend` is 0.5; no chapter's fog reaches past `FOG.far`; every chapter's air values are in range.
- [ ] Implement: `BLEND = 0.5`; the values below; the composite multiplies bloom by `g.bloom` and adds
  `uFlash × warp²` (the flash tints toward the chapters either side); `mood` sets the floodlight heads'
  emissive and the pools' colour to `g.lamp`.

| Chapter | fog near–far | lamp | bloom | mist | dust | fall m/s | clouds | wet |
|---|---|---|---|---|---|---|---|---|
| grid | 30–240 | #ffe2b0 | 1 | 0.25 | 0.5 | 0.15 | 0.3 | 0.15 |
| scam-detection | 45–240 | #dfe9ff | 0.9 | 0.1 | 0.35 | 0.1 | 0.15 | 0.05 |
| resume-analyzer | 18–190 | #f0d8ff | 1.1 | 0.45 | 0.6 | 0.1 | 0.55 | 0.2 |
| vehicle-counter | 14–160 | #ffb35c | 1.2 | 0.6 | 1 | 4 | 0.85 | 0.9 |
| pit-lane | 30–220 | #e6fff4 | 1 | 0.2 | 0.5 | 0.1 | 0.5 | 0.3 |
| paddock | 35–240 | #ffd08a | 1.1 | 0.35 | 0.7 | 0.05 | 0.4 | 0.1 |
| contact | 30–240 | #ffe2b0 | 1 | 0.2 | 0.4 | 0.1 | 0.25 | 0.15 |

- [ ] Tests pass; commit.

### Task 4: Atmosphere

**Files:** Create `src/lap/world/air.ts`, `tests/lap-air.test.ts`; modify `src/lap/world/surface.ts` (sky),
`src/lap/world/dressing.ts` (dust, flicker), `src/lap/world/index.ts`, `tests/lap-landmarks.test.ts`,
`tests/lap-dressing.test.ts`.

**Interfaces — produces:** `buildMist(): Group` (three layers named `mist-0..2`); the sky's uniforms
`uTime`, `uClouds`; the dust's `uTime`, `uFall`, `uAmount`, `uColor`; `flicker(id: number, time: number):
number` in `air.ts`, mirrored in GLSL.

- [ ] Unit tests: `flicker` is 1 for at least 85% of lamps at any time, never below 0.35, and dips for some
  lamps within 10 s; mist layers sit at 0.3, 0.8 and 1.5 m, follow the camera on the ground plane, and
  write no depth; the sky draws its stars itself (no `stars` Points), behind everything, beyond the fog;
  the dust keeps its count per tier and stays in the floodlights (the shader wraps it within 0.5–9.5 m).
- [ ] Implement: sky fbm clouds drifting with `uTime`, lit by the horizon, covering `uClouds` of the sky,
  dimming hashed twinkling stars above 15°; dust drifts with a per-mote wobble and falls at `uFall`,
  wrapped in its height band; mist layers of drifting fbm, alpha `mist × 0.18`, faded near and far; heads
  and pools flicker together by instance id; `mood` sets all of it.
- [ ] Tests pass; the contrast test still passes; commit.

### Task 5: Real surfaces

**Files:** Create `src/lap/world/surfaces.ts` (its own chunk), `tests/lap-surfaces.test.ts`; modify
`src/lap/world/surface.ts` (a lap/across attribute on the road and pit lane), `src/lap/main.ts`
(`loadSurfacesLater` after the photos; `LapDebug.surfaces`), `src/lap/stage.ts` (restore after context
loss), `e2e/look.spec.ts`.

**Interfaces — produces:** `loadSurfaces(renderer, scene, world, base): Promise<"loaded" | "partial">`;
`racingLineTexture(steps = 2048): DataTexture`; `LapDebug.surfaces: "loading" | "loaded" | "partial"`.

- [ ] Unit tests: `racingLineTexture` holds `circuit.line(u)` at every step; the road's geometry carries
  `aLap` (u, metres across) matching its positions.
- [ ] e2e: the surfaces load (`surfaces === "loaded"`), the road has a normal and a roughness map, the scene
  has an environment; with `public/textures/` blocked by `page.route`, `surfaces` is `"partial"` and the
  lap keeps drawing; after a context loss and restore, the road still has its maps.
- [ ] Implement: asphalt_track on the road and asphalt_pit_lane on the pit lane, tiled every 3 m, with a
  macro variation (world noise, ±15%); the rubber: within ~1 m of the racing line, albedo × (1 − 0.45),
  roughness × 0.75; wet patches where fbm(world xz / 9) passes a threshold set by `wet`: roughness → 0.08,
  albedo × 0.65; glints from the six nearest floodlight heads (GGX-like, lamp colour, falling with
  distance), updated as the camera moves; brushed_concrete on barriers and the pit wall; forest_ground_04
  on the ground, tiled every 6 m; the night HDRI through PMREM as the scene's environment at intensity
  0.35.
- [ ] Tests pass; commit.

### Task 6: Gate, review, previews

- [ ] `npm run build`, `npm test`, `npm run budget`, the e2e suite (greeting test excluded); record GPU
  frame times at rest and moving (med 1440×900, high at 2×).
- [ ] Fresh whole-branch review of this plan's range; one fix pass, test first.
- [ ] Reshoot the Phase 4 previews (stills, contact sheet, tour video) plus a transition strip across
  three chapter lines and a 6-second rest clip; check in with Luvneet.
