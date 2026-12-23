# Hot lap, Phase 4: the look — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the lap its look: a hand-written post-processing chain (tone mapping and bloom, grain and
vignette, depth of field, chromatic aberration with the sector-line warp, streaks and lens dirt), a
colour grade per chapter blended at the boundaries, and text that stays readable over the brightest
frames. Ends at Luvneet's check-in (a hard stop).

**Architecture:** The scene draws into a half-float target; `src/lap/look/post.ts` runs the passes on
full-screen triangles and writes the screen. The core passes (tone mapping, bloom, grain, vignette,
chromatic aberration, warp, dither) are in the first bundle; depth of field and streaks arrive by lazy
import after the first frame, like the props. Grades and the warp are pure functions of lap progress and
time, tested in Node; the passes are tested in the browser. The lap still draws only when something
moves.

**Tech Stack:** three r187 (WebGLRenderTarget with HalfFloatType, ShaderMaterial, DepthTexture), Vite,
TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-hot-lap-3d-design.md` (§5.3 the warp, §6.2 keyframes,
§6.4 the look, §6.5 tiers, §8 contrast, §9 budgets). Phase 1–3 plans and decision records sit beside this
file.

## Global Constraints

- Pass order (spec §6.4): tone mapping (ACES fit) + bloom (mip chain) → grain and vignette → depth of
  field → chromatic aberration (also the warp) → anamorphic streaks and lens dirt. Dither at the end.
  Build them in that order, one task each.
- Half-float render targets throughout. The gate already sends devices without float render targets to
  the basic page; `?force3d` skips that check, so the chain must still degrade on its own (Task 1).
- Each chapter has a grade: lift, gain, saturation, contrast, tint, exposure, fog colour and distances,
  sky. Grades blend across chapter boundaries by the interpolated chapter index (`chapterAt`).
- Tiers (spec §6.5): low = no depth of field, 4 bloom levels, render scale 0.75. *(Plan's call:)* low
  also has no streaks; med = everything at 6 bloom levels; high = everything, full-resolution effects.
- Initial JS stays under 300 KB gzip (now 170.6 KB). Depth of field and streaks load on demand
  (spec §9); `npm run budget` fails if their shaders reach the initial scripts.
- The racing line stays the signal colour `#d4ff3a` in every grade: grades tint the world, not the motif.
- No new asset files: the lens dirt is generated in code (no licence to record).
- The lap draws only when something moves (or a warp is fading). Grain changes only on frames that are
  drawn anyway; nothing animates at rest.
- The draw caps from Phase 3 hold with every pass counted: q=low ≤ 60 calls and ≤ 250k triangles; q=med
  on desktop ≤ 90 calls and ≤ 600k triangles.
- UI text keeps at least 4.5:1 contrast against the frame behind it (spec §8), with a scrim where needed.
- Every word on the page still comes from `src/content.ts`; this phase adds no visible words.
- Phase 4 ends with a check-in. Nothing from Phase 5 starts before Luvneet replies.

## Review Focus

1. **A GPU that can't render to half-float targets at runtime** (despite the gate, or under `?force3d`):
   the lap renders straight to the screen with no passes, warns once, and the text is unaffected. → Task 1.
2. **Resizing, rotating a phone, or moving the window to a screen with another pixel ratio:** every target
   is resized, the old ones are freed, and bloom doesn't stretch. → Tasks 1 and 9.
3. **A map-link jump or a hard fling across several chapter lines:** the warp fires at most once per
   0.6 s, scaled by speed, never on page load or a deep link, and the lap stops drawing when it fades.
   → Task 5.
4. **Bright frames behind text** (the glowing line, the gantry lights, a warp flash): every text block
   keeps 4.5:1. → Task 8.
5. **The WebGL context is lost and restored with every pass running at q=med:** all targets and the lens
   dirt come back, and the frame matches the one before. → Task 9.

---

## File structure

| File | Responsibility |
|---|---|
| `src/lap/look/fx.ts` | The pass names, which ones each tier runs, and the `?fx=` debug flag's filter |
| `src/lap/look/post.ts` | The chain: the half-float scene target, pass ordering, resize, dispose, lazy passes |
| `src/lap/look/shaders.ts` | Shared GLSL: the full-screen vertex shader, ACES fit, sRGB encode, hash noise |
| `src/lap/look/bloom.ts` | Bloom mip chain (threshold, downsample, tent upsample) |
| `src/lap/look/composite.ts` | Tone map + bloom + grade + chromatic aberration/warp + vignette + grain + dither → screen |
| `src/lap/look/dof.ts` | Depth of field (lazy) |
| `src/lap/look/streaks.ts` | Anamorphic streaks and lens dirt (lazy) |
| `src/lap/look/dirt.ts` | The generated lens-dirt texture |
| `src/lap/look/grade.ts` | The seven grades, `gradeAt(t)`, `mixGrade`, applying fog and sky |
| `src/lap/look/warp.ts` | The sector-line warp's state: when it fires, how strong, how it fades |
| `src/lap/keyframes.ts`, `path.ts` | Keyframes and poses gain a focus distance |
| `src/lap/stage.ts`, `main.ts` | Render through the chain; `__lap.look()`; frame-wide renderer stats |
| `src/lap/flags.ts` | `?fx=` |
| `src/styles/lap.css` | The text scrim (Task 8) |
| `tools/budget.mjs` | Flags the lazy passes' shaders in the initial scripts |
| `tools/look-strip.mjs` | Shoots one moment with the passes added one at a time, for the check-in |
| `e2e/lap-helpers.ts` | The lap e2e helpers, moved out of `lap.spec.ts` so `look.spec.ts` can share them |
| `e2e/look.spec.ts` | Browser tests for the chain |

## Shared interfaces

```ts
// src/lap/look/fx.ts
export type FxName = "tone" | "bloom" | "grain" | "vignette" | "dof" | "ca" | "warp" | "streaks" | "dirt";
export const ALL_FX: readonly FxName[]; // in pass order
export function fxFor(tier: Tier, only?: readonly FxName[] | "none"): FxName[]; // low drops dof, streaks, dirt

// src/lap/look/grade.ts
export type Grade = {
  exposure: number;                 // EV
  contrast: number;                 // 1 = unchanged, around mid-grey 0.18
  saturation: number;               // 1 = unchanged
  lift: Vec3; gain: Vec3; tint: Vec3; // linear, per channel
  fog: { color: string; near: number; far: number };
  sky: { zenith: string; horizon: string };
};
export const GRADES: Record<StopId, Grade>;
export function mixGrade(a: Grade, b: Grade, w: number): Grade;
export function gradeAt(t: number): { grade: Grade; from: StopId; to: StopId; blend: number };
export function applyGrade(scene: Scene, sky: Mesh, g: Grade): void;

// src/lap/look/warp.ts
export const WARP = { seconds: 0.45, cooldown: 0.6, fullSpeed: number /* progress per second */ };
export function linesBetween(t0: number, t1: number): number; // chapter boundaries crossed
export function createWarp(): { step(t: number, velocity: number, dt: number, jumped: boolean): number; readonly active: boolean };

// src/lap/look/post.ts
export type LookFrame = { grade: Grade; warp: number; focus: number; seed: number };
export type PassContext = { renderer: WebGLRenderer; camera: PerspectiveCamera; color: Texture; depth: DepthTexture; frame: LookFrame };
/** A pass that arrives later. "dof" returns the blurred colour, which replaces `color` for the rest of
    the chain; "streaks" returns its streak texture, which the composite adds. */
export type LazyPass = { name: "dof" | "streaks"; render(ctx: PassContext): Texture; resize(width: number, height: number): void; dispose(): void };
export type Post = {
  render(scene: Scene, camera: PerspectiveCamera, f: LookFrame): void;
  resize(width: number, height: number): void;  // drawing-buffer pixels
  add(pass: LazyPass): void;
  dispose(): void;
  readonly passes: FxName[];                      // what actually runs, in order
};
export function createPost(renderer: WebGLRenderer, tier: Tier, fx: FxName[]): Post;

// keyframes.ts: Keyframe gains `focus?: number`; Pose gains `focus: number` (metres; default |look − pos|)
// flags.ts: Flags gains `fx?: FxName[] | "none"`
// stage.ts: render(pose, sway?, look?: LookFrame); Stage gains `readonly post: Post`
// world/index.ts: World gains `readonly sky: Mesh`
// main.ts: LapDebug gains look(): { passes: FxName[]; from: StopId; to: StopId; blend: number; warp: number }
```

`renderer.info.autoReset` becomes `false`; `post.render` resets it once at the start of each frame, so
`__lap.info()` counts every pass of the last frame, not only the last draw.

---

### Task 1: The half-float target and the tone-mapping pass

**Files:**
- Create: `src/lap/look/fx.ts`, `src/lap/look/post.ts`, `src/lap/look/shaders.ts`, `src/lap/look/composite.ts`, `e2e/lap-helpers.ts`, `e2e/look.spec.ts`
- Modify: `src/lap/flags.ts`, `src/lap/stage.ts`, `src/lap/main.ts`, `e2e/lap.spec.ts` (imports the moved helpers)
- Test: `tests/lap-look-fx.test.ts`, `tests/lap-flags.test.ts`, `e2e/look.spec.ts`

**Interfaces:**
- Consumes: `Tier`, `TIERS`, `Stage`, `LapDebug`
- Produces: `FxName`, `ALL_FX`, `fxFor`, `Post`, `createPost`, `LookFrame`, `Flags.fx`, `__lap.look()`

- [ ] **Step 1: Write the failing tests**

`tests/lap-look-fx.test.ts`:
```ts
it("runs every pass on med and high, in the spec's order", () => {
  expect(fxFor("med")).toEqual(["tone", "bloom", "grain", "vignette", "dof", "ca", "warp", "streaks", "dirt"]);
  expect(fxFor("high")).toEqual(fxFor("med"));
});
it("leaves depth of field, streaks and dirt off the low tier", () => {
  expect(fxFor("low")).toEqual(["tone", "bloom", "grain", "vignette", "ca", "warp"]);
});
it("narrows to the ?fx list, keeping pass order, and never adds what the tier leaves out", () => {
  expect(fxFor("med", ["bloom", "tone"])).toEqual(["tone", "bloom"]);
  expect(fxFor("low", ["dof", "tone"])).toEqual(["tone"]);
  expect(fxFor("med", "none")).toEqual([]);
});
```
`tests/lap-flags.test.ts` (add): `parseFlags("?fx=tone,bloom,nope").fx` → `["tone", "bloom"]`;
`parseFlags("?fx=none").fx` → `"none"`; `parseFlags("").fx` → `undefined`.

`e2e/look.spec.ts`:
- "the lap draws through the pass chain": at `/?force3d&q=med`, `__lap.look().passes` starts with
  `"tone"`; the canvas is not flat (`canvasStats(page).spread > 20`); no page errors.
- "?fx=none draws straight to the screen": `look().passes` is `[]`; canvas not flat.
- "a GPU without half-float targets gets the plain lap, and one warning": an init script makes
  `WebGL2RenderingContext.prototype.getExtension` return `null` for `EXT_color_buffer_float` and
  `EXT_color_buffer_half_float`; at `/?force3d&q=med`: `look().passes` is `[]`, the canvas is not flat,
  exactly one console warning mentions "half-float", no page errors, the first chapter's heading is visible.

- [ ] **Step 2: Run them and watch them fail** — `npx vitest run tests/lap-look-fx.test.ts tests/lap-flags.test.ts`
  Expected: FAIL, `fxFor` is not defined / `fx` undefined. `npx tsc --noEmit` fails on `look()`.

- [ ] **Step 3: Implement.**
  - `fxFor(tier, only)` and `parseFlags` `fx` (unknown names dropped; `none` kept as `"none"`).
  - `createPost`: if `fx` is empty or `renderer.extensions.has("EXT_color_buffer_float")` is false,
    return a pass-through `Post` (render straight to the screen; `passes = []`), warning once with
    "half-float" in the message when the extension is the reason.
  - Otherwise a scene `WebGLRenderTarget` (HalfFloatType, `DepthTexture`, `samples: TIERS[tier].msaa ? 4 : 0`),
    and the composite `ShaderMaterial` on one full-screen triangle (`toneMapped: false`, no
    `colorspace_fragment`): exposure → ACES fit (Narkowicz) → manual linear-to-sRGB → triangular dither of
    ±1/255 from a hash of `gl_FragCoord` and `seed`. Later tasks add their terms to this shader behind
    `#define`s chosen from `passes`.
  - Stage: the renderer is created with `antialias: false` (MSAA moves to the scene target);
    `render(pose, sway, look)` hands the frame to `post.render`; `resize` calls `post.resize` with the
    drawing-buffer size; `dispose` calls `post.dispose`. `renderer.info.autoReset = false`.
  - main.ts: builds a `LookFrame` per drawn frame (grade = `GRADES.grid` until Task 7, warp 0,
    focus = pose.focus once Task 4 lands, else 0; seed = `debug.frames`); `look()` on `__lap`.
  - Move `running`, `settled`, `atRest`, `toMiddle`, `canvasStats`, `canvasSpread` from `e2e/lap.spec.ts`
    into `e2e/lap-helpers.ts` and import them in both specs.

- [ ] **Step 4: Run** `npx vitest run`, `npm run build`, then
  `npx playwright test e2e/look.spec.ts e2e/lap.spec.ts`
  Expected: all pass. The draw-budget test still passes (one composite call added).

- [ ] **Step 5: Commit** — `git commit -m "The lap draws into a half-float target and tone-maps it"`

### Task 2: Bloom

**Files:**
- Create: `src/lap/look/bloom.ts`
- Modify: `src/lap/look/post.ts`, `src/lap/look/composite.ts`, `src/lap/world/line.ts` (HDR intensity), `src/lap/world/props.ts` (start-gantry lamps' emissive intensity)
- Test: `tests/lap-look-fx.test.ts`, `e2e/look.spec.ts`

**Interfaces:**
- Produces: `BLOOM = { levels: Record<Tier, number>; threshold: number; knee: number; strength: number }`,
  `bloomSizes(width, height, levels): [number, number][]`

- [ ] **Step 1: Write the failing tests**
  - Unit: `BLOOM.levels` is `{ low: 4, med: 6, high: 6 }`; `bloomSizes(1440, 900, 6)` halves each level,
    rounding up, starting at half size (`[720, 450]`, `[360, 225]`, …), and no size falls below 1.
  - Unit (`tests/lap-line.test.ts`): the line's base colour uniform is the signal colour times
    `LINE_HDR` with `LINE_HDR >= 2`, so it crosses the bloom threshold.
  - e2e "the racing line glows": at the middle of `scam-detection` (q=med), the canvas's mean brightness
    with bloom (`?fx=tone,bloom`) is higher than without (`?fx=tone`), and a 9×9 window just beside the
    line's brightest pixel is brighter with bloom.
  - e2e "the racing line stays the signal colour": at the middle of every chapter, the hue of the most
    saturated bright pixels (S > 0.5, V > 0.6) is within 12° of `#d4ff3a`'s hue.

- [ ] **Step 2: Run them and watch them fail.**
- [ ] **Step 3: Implement** a mip chain on half-float targets: a soft-knee threshold prefilter into the
  first level, 13-tap downsamples, tent-filter upsamples adding back up the chain; the composite adds
  `bloom * BLOOM.strength` before exposure. Targets resize with the post and are disposed with it.
- [ ] **Step 4: Run** the unit suite, build, `npx playwright test e2e/look.spec.ts e2e/lap.spec.ts -g "budget|glows|signal|leaks"`.
  Expected: pass; low ≤ 60 calls, med ≤ 90 calls at every chapter.
- [ ] **Step 5: Commit** — `git commit -m "Bloom: the racing line and the start lights glow"`

### Task 3: Grain and vignette

**Files:** Modify `src/lap/look/composite.ts`, `src/lap/main.ts`. Test: `e2e/look.spec.ts`, `e2e/lap.spec.ts`

- [ ] **Step 1: Write the failing tests**
  - e2e "grain is fine, and still at rest": `__lap.frames` does not grow over 1 s at rest (the existing
    "draws only when something moves" test keeps passing), and two drawn frames at the same pose
    (two `redraw()` calls) differ by more than 3 levels in fewer than 40% of pixels: grain, not snow.
  - e2e "the vignette darkens the corners": at the middle of `grid` (q=med), mean brightness of the four
    corner 64×64 patches is lower with `vignette` than without, and the centre 64×64 patch is within 3%.
- [ ] **Step 2: Fail.** **Step 3: Implement** film grain (luminance-weighted, stronger in shadows,
  amplitude ≤ 0.04 in display space, seeded per drawn frame) and a smooth elliptical vignette
  (strength 0.35, reaching the corners only). **Step 4: Run** unit, build, look + lap specs.
- [ ] **Step 5: Commit** — `git commit -m "Grain and vignette"`

### Task 4: Depth of field (lazy)

**Files:**
- Create: `src/lap/look/dof.ts`
- Modify: `src/lap/keyframes.ts`, `src/lap/path.ts`, `src/lap/look/post.ts`, `src/lap/main.ts`, `tools/budget.mjs`, `tests/budget.test.ts`
- Test: `tests/lap-keyframes.test.ts`, `tests/lap-path.test.ts`, `tests/budget.test.ts`, `e2e/look.spec.ts`

**Interfaces:**
- Produces: `Keyframe.focus?`, `Pose.focus`; `dof.ts` exports `createDof(renderer: WebGLRenderer): LazyPass`, added with `post.add`;
  its fragment shader contains the line `#define PASS_DOF`.

- [ ] **Step 1: Write the failing tests**
  - Unit: a pose without `focus` keyframes focuses at `|look − pos|`; with them, focus is interpolated
    like fov and never drops below 2 m or rises above 400 m across 4,001 samples of `PATH`.
  - Unit: every reading moment (`globalT(i, 0.5)` for each stop) focuses within 15% of the distance to
    that chapter's landmark (`LANDMARKS`), so the landmark is sharp when the text is read.
  - Unit (`budget.test.ts`): `problems()` reports `/depth of field/` for a buffer containing `#define PASS_DOF`.
  - e2e "depth of field arrives after the first frame on med, never on low": at q=med, `look().passes`
    gains `"dof"` once `settled`; at q=low it never does.
- [ ] **Step 2: Fail.** **Step 3: Implement** `focus` on keyframes (set at the reading moments only;
  elsewhere the default) and a half-resolution gather: circle of confusion from the scene depth and
  `focus`, a 16-tap golden-angle blur, mixed back by CoC. `createDof` is imported after the props
  (`import("./look/dof")`), and the budget flags `PASS_DOF` in initial scripts.
- [ ] **Step 4: Run** unit, build, `npm run budget` (expect "PASS_DOF" absent from initial), look + lap specs.
- [ ] **Step 5: Commit** — `git commit -m "Depth of field at the reading moments, loaded after the first frame"`

### Task 5: Chromatic aberration and the sector-line warp

**Files:**
- Create: `src/lap/look/warp.ts`
- Modify: `src/lap/look/composite.ts`, `src/lap/main.ts`
- Test: `tests/lap-warp.test.ts`, `e2e/look.spec.ts`

**Interfaces:**
- Consumes: `chapterAt`, `chapterStart`
- Produces: `WARP`, `linesBetween`, `createWarp`

*(Plan's call:)* every chapter boundary is a "sector line" for the warp: each chapter is its own world
with its own grade, and the warp is what hides the change.

- [ ] **Step 1: Write the failing tests** (`tests/lap-warp.test.ts`)
```ts
it("counts the chapter lines between two points, either way", () => {
  expect(linesBetween(0.01, chapterStart(1) + 0.01)).toBe(1);
  expect(linesBetween(chapterStart(3) + 0.01, 0.01)).toBe(3);
  expect(linesBetween(0.2, 0.2)).toBe(0);
});
it("doesn't fire on the first frame, a deep link or an instant jump", () => {
  const w = createWarp();
  expect(w.step(chapterStart(2) + 0.01, 0, 1 / 60, false)).toBe(0); // first frame
  expect(w.step(chapterStart(4) + 0.01, 0, 1 / 60, true)).toBe(0);  // jumped
});
it("fires when the lap crosses a line, scaled by speed, and fades to exactly 0", () => {
  const w = createWarp();
  w.step(chapterStart(1) - 0.002, WARP.fullSpeed / 2, 1 / 60, false);
  const s = w.step(chapterStart(1) + 0.002, WARP.fullSpeed / 2, 1 / 60, false);
  expect(s).toBeCloseTo(0.5, 1);
  let last = s;
  for (let i = 0; i < 60; i++) last = w.step(chapterStart(1) + 0.002, 0, 1 / 60, false);
  expect(last).toBe(0);
  expect(w.active).toBe(false);
});
it("fires at most once in its cooldown, however many lines a fling crosses", () => {
  // three crossings 0.1 s apart at full speed: one warp, not three
});
```
  - e2e "crossing a line at speed warps, then the lap rests": scroll from the end of `grid` into
    `scam-detection` at speed; `look().warp` rises above 0 and is 0 again within 1 s, after which
    `frames` stops growing.
  - e2e "a deep link never warps": `/?force3d&q=med#vehicle-counter`: `look().warp` stays 0 from load.
- [ ] **Step 2: Fail.** **Step 3: Implement** the warp state (strength `min(1, |v| / WARP.fullSpeed)` on a
  crossing, eased out over `WARP.seconds`, cooldown `WARP.cooldown`, instant jumps never fire); main.ts
  keeps drawing while `warp.active`. In the composite: a constant, subtle radial chromatic aberration
  (≤ 1.5 px at 1080p at the corners), multiplied up by the warp, plus an 8-tap radial blur and a short
  exposure flash (≤ +0.6 EV) scaled by the warp.
- [ ] **Step 4: Run** unit, build, look + lap specs (the "draws only when something moves" test included).
- [ ] **Step 5: Commit** — `git commit -m "Chromatic aberration, and a speed warp at every chapter line"`

### Task 6: Anamorphic streaks and lens dirt (lazy)

**Files:**
- Create: `src/lap/look/streaks.ts`, `src/lap/look/dirt.ts`
- Modify: `src/lap/look/post.ts`, `src/lap/main.ts`, `tools/budget.mjs`, `tests/budget.test.ts`
- Test: `tests/lap-dirt.test.ts`, `tests/budget.test.ts`, `e2e/look.spec.ts`

**Interfaces:**
- Produces: `lensDirt(size?: number, seed?: number): DataTexture`; `createStreaks(renderer: WebGLRenderer): LazyPass`, added with `post.add`;
  the streak shader contains `#define PASS_STREAKS`.

- [ ] **Step 1: Write the failing tests**
  - Unit: `lensDirt(256, 7)` is deterministic (same bytes twice), single-channel, mean below 0.15 (mostly
    clean glass), with at least 20 soft specks; a different seed gives different bytes.
  - Unit: `problems()` reports `/streaks/` for a buffer containing `#define PASS_STREAKS`.
  - e2e "streaks arrive after the first frame on med, never on low" (like Task 4).
  - e2e "the start lights streak sideways": at `grid` start (q=med), with `streaks`, a horizontal band
    through the brightest gantry lamp is brighter 80 px to its side than without; the same distance above
    it is unchanged within 3%.
- [ ] **Step 2: Fail.** **Step 3: Implement** a bright-pass into a quarter-height target, a horizontal-only
  blur chain (wide, cool-white tint), added in the composite; the dirt texture multiplies the bloom and
  streaks (dirt shows only where light hits it). Loaded after the depth of field.
- [ ] **Step 4: Run** unit, build, budget, look + lap specs.
- [ ] **Step 5: Commit** — `git commit -m "Anamorphic streaks and lens dirt, loaded after the first frame"`

### Task 7: A grade per chapter, blended at the boundaries

**Files:**
- Create: `src/lap/look/grade.ts`
- Modify: `src/lap/look/composite.ts`, `src/lap/world/index.ts` (expose `sky`), `src/lap/main.ts` (replaces the fixed fog/background lines 70–72)
- Test: `tests/lap-grade.test.ts`, `e2e/look.spec.ts`

**Interfaces:**
- Consumes: `chapterAt`, `StopId`, `FOG`, `ZENITH`, `HORIZON`
- Produces: `Grade`, `GRADES`, `mixGrade`, `gradeAt`, `applyGrade`

Starting grades (*plan's call*, tuned by eye before the check-in; Luvneet's notes decide the rest):

| Chapter | Mood | Exposure | Tint (r, g, b) | Fog colour | Sky zenith / horizon |
|---|---|---|---|---|---|
| grid | night, neutral | 0 | 1, 1, 1 | `#1a1d26` | `#05070d` / `#1a1d26` |
| scam-detection | cool, clinical | −0.1 | 0.92, 0.98, 1.08 | `#141b2a` | `#04070f` / `#141b2a` |
| resume-analyzer | violet dusk | 0 | 1.04, 0.95, 1.06 | `#1e1626` | `#07050d` / `#1e1626` |
| vehicle-counter | sodium street light | 0.05 | 1.10, 1.00, 0.86 | `#2a1c10` | `#070503` / `#2a1c10` |
| pit-lane | fluorescent | 0.1 | 0.94, 1.05, 1.00 | `#12201c` | `#030806` / `#12201c` |
| paddock | golden hour, like the photos | 0.1 | 1.08, 1.00, 0.92 | `#3a2416` | `#0b0710` / `#3a2416` |
| contact | night, lifted | 0.15 | 1, 1, 1 | `#1a1d26` | `#05070d` / `#1a1d26` |

Contrast 1.05, saturation 0.95, lift 0, gain 1 everywhere to start; fog near 30 and far 240 everywhere.

- [ ] **Step 1: Write the failing tests** (`tests/lap-grade.test.ts`)
  - "is each chapter's own grade at its reading moment": `gradeAt(globalT(i, 0.5)).grade` deep-equals
    `GRADES[id]`, `blend` 0.
  - "blends smoothly across every boundary": across 20,001 samples of t, no grade number jumps by more
    than 2% of its range between neighbouring samples; at each boundary `blend` is 0.5.
  - "keeps the fog inside the distance the trackside culling assumes": every grade's `fog.far <= FOG.far`
    and `fog.near < fog.far`.
  - "never tints the world past 12% on any channel", so the signal line keeps its hue (each tint
    component within 0.88…1.12).
  - "mixGrade at 0 and 1 returns its ends".
  - e2e "each chapter has its own colour": the mean canvas colour at the middle of `vehicle-counter` is
    warmer (r/b higher) than at the middle of `scam-detection`; `look()` reports `from`/`to`/`blend`
    matching the chapter. The Task 2 signal-colour test still passes with the grades in.
- [ ] **Step 2: Fail.** **Step 3: Implement** the table above; blend over ±0.12 of chapter progress
  around each boundary with a smoothstep; `applyGrade` sets `scene.fog` (colour, near, far),
  `scene.background` and the sky's `uZenith`/`uHorizon`; the composite applies lift/gain/tint/contrast/
  saturation in linear before the ACES fit. The grade touches every pixel, the line included: the ±12%
  tint cap keeps its hue, and Task 2's signal-colour test checks it in every chapter.
- [ ] **Step 4: Run** unit, build, look + lap specs.
- [ ] **Step 5: Commit** — `git commit -m "A colour grade per chapter, blended at the boundaries"`

### Task 8: Text that stays readable over the brightest frames

**Files:** Modify `src/styles/lap.css` (and `src/lap/render.ts` only if a wrapper is needed). Test: `e2e/look.spec.ts`

- [ ] **Step 1: Write the failing test** "every text block keeps 4.5:1 against the frame behind it":
  desktop and phone, q=med and q=low, at the start and middle of each chapter: for each visible text
  element in the panel and HUD (`h1, h2, h3, p, li, a, dt, dd`), screenshot its box with the page's text
  hidden (`color: transparent` on the panel), take the 98th-percentile luminance of the pixels behind it,
  and compare with the element's computed text colour: ratio ≥ 4.5 (≥ 3 for text ≥ 24 px or bold ≥ 18.7 px).
- [ ] **Step 2: Run it.** Expected: fails where the glowing line or the gantry lights pass behind text
  (the Phase 3 contact sheet shows the line behind the Sector 2 copy). Record which blocks fail.
- [ ] **Step 3: Implement** the smallest scrim that passes: a soft dark gradient behind the panel column
  (and the HUD where needed), not a box; keep the canvas visible beside it.
- [ ] **Step 4: Run** the test and axe (`npx playwright test -g "axe"`). Expected: pass.
- [ ] **Step 5: Commit** — `git commit -m "A scrim keeps the text readable over the brightest frames"`

### Task 9: Guard rails with every pass running

**Files:** Modify `e2e/lap.spec.ts`, `e2e/look.spec.ts`. (Code only if a test fails: test first, then fix.)

- [ ] **Step 1: Write the tests**
  - Extend "losing the WebGL context…" to run at q=med after `settled` with every pass (DoF and streaks
    loaded): after restore, the frame's mean brightness is within 10% of the one before.
  - "resizing frees the old targets": at q=med, record `info().textures`; resize the viewport five
    times (1440×900 → 800×600 → 1920×1080 → 375×812 → 1440×900, waiting a frame each); `textures`
    returns to its first value.
  - The draw-budget test already counts every pass (Task 1's `autoReset = false`); it must still pass.
- [ ] **Step 2: Run them.** A pass is a guard rail, not a RED; a failure is fixed test-first.
- [ ] **Step 3: Measure** (scratch, for the check-in, not a test): GPU frame cost per chapter at q=med and
  q=high through Edge on the desktop GPU, and at q=low with a 375×812 viewport.
- [ ] **Step 4: The whole gate:** `npm test && npm run build && npm run budget && npx playwright test --grep-invert "the greeting turns the name into each phrase"`. Expected: exit 0.
- [ ] **Step 5: Commit** — `git commit -m "Guard rails for the pass chain: context loss, resizes, draw calls"`

### Task 10: The look check-in (hard stop)

**Files:** Create `tools/look-strip.mjs`; modify `tools/lap-tour.mjs` (an optional query to append, e.g. `&q=high`)

- [ ] **Step 1: The tour** at q=med on the GPU (`LAP_CHANNEL=msedge`) into `docs/previews/phase-4/`:
  14 stills, `contact-sheet.png`, `tour.webm`.
- [ ] **Step 2: The build-up strips:** `node tools/look-strip.mjs <baseURL> docs/previews/phase-4 <stop>`
  for `scam-detection`, `vehicle-counter` and `paddock`: the same moment with `?fx=none`, then `tone`,
  `+bloom`, `+grain,vignette`, `+dof`, `+ca`, `+streaks,dirt`, then the full look with grades, labelled.
- [ ] **Step 3: A warp still:** a frame captured mid-warp while crossing into `scam-detection` at speed.
- [ ] **Step 4: Send** the contact sheet, the strips, the warp still and the video, with the budget total,
  the draw calls per chapter, the frame costs, and the rulings. Ask Luvneet to approve the look or give
  notes per chapter. **Stop until he replies.**

---

## Self-review notes

- Spec §6.4: Tasks 1–7 in its order; dither is in Task 1's composite and stays last. §5.3 warp: Task 5.
  §6.2 focus distance and grade weights: Task 4 (focus) and Task 7 (grades by chapter index, which the
  spec names as the blend source). §6.5 tiers: Task 1's `fxFor` and Task 2's bloom levels. §8 contrast:
  Task 8. §9 lazy DoF and streaks: Tasks 4 and 6, guarded by the budget.
- The frame-time watchdog, per-chapter loading and the loader stay in Phase 7.
