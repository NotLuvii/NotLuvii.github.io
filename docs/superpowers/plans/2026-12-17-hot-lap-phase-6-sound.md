# Hot lap, Phase 6: sound — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the lap sound that is off until the visitor chooses it. A choice at the grid ("Start
with sound" or "Start muted") is remembered on the device, and a toggle stays in the header. Music is
synthesized in the browser: a slow pad and a pulse through a low-pass filter that each chapter sets
and the scroll speed opens. Effects are synthesized for the lap's moments: the start lights, each
sector line, the scam verdict, each garage and the finish. Buttons and sheets click quietly.

**Architecture:**
- The header toggle and the entry card are written by the build from `content.ts`. A small switch
  module ships in the first load; it creates and resumes the `AudioContext` inside the visitor's
  gesture.
- Everything audible lives in one lazy chunk, `src/lap/sound/sound.ts`, imported only once sound is
  chosen. It is built on `@audiorective/core` (processors, params, engine) and
  `@audiorective/clock` (the pulse's timing), per the audiorective skill.
- Audio behaviour is methods on `AudioProcessor` subclasses. A director, called from the lap's frame
  loop, maps lap state to those methods and schedules nothing itself.
- Pure maths lives in modules that import no audio code, so Vitest tests it in Node: the mood per
  chapter, the filter cutoff, which cues lie between two points of the lap, the reverb's impulse and
  the stored choice.
- The audio graph is tested in the real browser through a meter on the master bus, exposed on
  `__lap.sound`.

**Tech Stack:** TypeScript, Vite, Web Audio, `@audiorective/core` 2.3.2 and `@audiorective/clock`
2.3.2 (MIT), Vitest, Playwright, axe.

**Spec:** `docs/superpowers/specs/2026-12-15-hot-lap-3d-design.md`: 5.1 Entry, 5.4 The interface
(sound toggle), 5.7 Sound, 8 Accessibility, 9 Budgets, 10 Testing, 11 Assets and licences.

## Global Constraints

- "Default and fallback: muted. Before the choice, nothing makes a sound and no audio is downloaded." (5.1)
- "The choice is remembered on the device; a returning visitor skips the question but can change it from the sound toggle." (5.1)
- "Music: synthesized in the browser (a slow pad and pulse), so there is no music file to license or download. A low-pass filter opens and closes per chapter and with scroll speed." (5.7)
- "SFX: synthesized for story moments: the start gantry lights, crossing a sector line, the verdict landing on the S1 screen, a garage door, the finish." (5.7)
- "UI: small clicks for buttons and modal open/close, very quiet." (5.7)
- Audio operations are methods on `AudioProcessor` subclasses. Callers set params or call methods; nothing outside a processor touches `currentTime` (audiorective skill).
- Every visible or accessible word comes from `content.ts`. The basic page stays silent.
- Initial JavaScript stays under 300 KB gzipped (`npm run budget`). The sound chunk is never preloaded.
- No audio files and no samples, so no Splice and no new licences beyond the two MIT packages and their MIT dependencies (`alien-signals`, `immer`), credited in the README.
- The toggle is a real `<button>` with `aria-pressed` and the site's focus ring; it is in the tab order after the speed readout and before "Basic portfolio".

## Review Focus

1. **iOS Safari and Chrome only let an `AudioContext` start inside a gesture.** If the context is
   created after an `await` (the chunk loading), it stays suspended and the visitor hears nothing.
   The switch creates and resumes it synchronously in the handler. Task 3 tests this.
2. **A deep link with sound on must not fire every cue between the grid and the chapter.** A visitor
   landing on `#paddock` must not hear five sector whooshes, a verdict and seven garage doors at
   once. The director's first update sets its start point. Task 5 tests this.
3. **Rapid toggling must leave one context and one set of voices.** On, off, on within 100 ms ends
   in the last state, with one context, four pad voices and no doubled pulse. Task 3 tests this.
4. **Storage may be blocked** (Safari private browsing, strict settings), so `localStorage` throws.
   The choice still works for the visit and nothing throws. Tasks 1 and 3 test this.
5. **The sound chunk can fail to load** (offline, a deploy mid-visit). The toggle returns to off, the
   card hides, and the page keeps working with no page error. Task 3 tests this.

---

### Task 1: The choice and the toggle

**Files:**
- Modify: `package.json`, `package-lock.json` (install `@audiorective/core@2.3.2 @audiorective/clock@2.3.2`, exact)
- Modify: `src/content.ts` (`lap.sound`)
- Create: `src/lap/sound/choice.ts`
- Create: `src/lap/sound/switch.ts`
- Modify: `src/lap/render.ts`, `src/lap/lap.css`, `src/lap/main.ts`
- Modify: `README.md` (Credits: the two packages and their MIT dependencies)
- Test: `tests/lap-sound-choice.test.ts`, `tests/lap-render.test.ts`, `e2e/sound.spec.ts` (new)

**Interfaces:**
- Produces: `lap.sound = { toggle: "Sound", on: "Start with sound", off: "Start muted", group: "Sound for the lap" }` in `content.ts`.
- Produces: `type Choice = "on" | "off"`; `const CHOICE_KEY = "lap-sound"`; `readChoice(storage: Pick<Storage, "getItem"> | null): Choice | undefined`; `writeChoice(storage: Pick<Storage, "setItem"> | null, c: Choice): void`. Neither throws, whatever the storage does.
- Produces: `mountSound(doc: Document, opts: { tier: Tier; load: () => Promise<typeof import("./sound")> }): SoundSwitch` in `switch.ts`, with `type SoundSwitch = { update(s: { t: number; velocity: number; chapter: number }): void; readonly debug: SoundDebug }` and `type SoundDebug = { choice: Choice | "unset"; state: "none" | "loading" | "running" | "suspended" | "failed"; contexts: number; pads: number; cutoff: number; chord: number[]; cues: Record<string, number>; level: number; peak: number; peakMax: number; voices: number }`. In this task `update` is a no-op and `state` stays `"none"`.
- Produces markup: `<button type="button" class="hud-link sound-toggle" data-sound aria-pressed="false">Sound</button>` in the header between the speed readout and "Basic portfolio"; and `<div class="entry" data-entry role="group" aria-label="Sound for the lap" hidden>` holding `<button type="button" class="pill" data-enter="on">` and `<button type="button" class="pill" data-enter="off">`, written right after the header.
- `main.ts` sets `debug.sound = sw.debug` (so `window.__lap.sound`) and calls `sw.update({ t: progress.value, velocity: progress.velocity, chapter: debug.chapter })` in `frame()` after `markGarage`.

- [ ] **Step 1: Install the packages**

Run: `npm install --save-exact @audiorective/core@2.3.2 @audiorective/clock@2.3.2`
Expected: both in `dependencies`; `npm ls alien-signals` shows one version.

- [ ] **Step 2: Write the failing unit tests**

`tests/lap-sound-choice.test.ts`:
- `readChoice` returns `"on"` and `"off"` from a storage holding them, `undefined` for a missing key, a stray value, a `null` storage, and a storage whose `getItem` throws.
- `writeChoice` stores `"on"` under `"lap-sound"`, and returns quietly for `null` storage and for a storage whose `setItem` throws.

`tests/lap-render.test.ts`, new cases:
- "the header has the sound toggle, off, between the speed and the basic portfolio": `body` matches `/data-speed[\s\S]*<button type="button" class="hud-link sound-toggle" data-sound aria-pressed="false">Sound<\/button>[\s\S]*basic-link/`.
- "the entry card offers both choices, hidden until the script shows it": `body` contains `data-entry role="group" aria-label="Sound for the lap" hidden`, plus `data-enter="on">Start with sound<` and `data-enter="off">Start muted<`.

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest run tests/lap-sound-choice.test.ts tests/lap-render.test.ts`
Expected: FAIL (`choice.ts` not found; the header has no toggle).

- [ ] **Step 4: Implement `choice.ts`, the labels and the markup**

`readChoice` and `writeChoice` wrap the storage call in `try`. The render reads every label from `lap.sound`.

- [ ] **Step 5: Run the unit tests**

Run: `npx vitest run`
Expected: PASS, every file.

- [ ] **Step 6: Write the failing browser tests** (`e2e/sound.spec.ts`; URL `/?force3d&q=low&still`)

- "a first visit offers the choice, and nothing sounds or downloads before it". An init script wraps `window.AudioContext` to count constructions in `window.__ctxMade`. After `running(page)`:
  - `[data-entry]` is visible;
  - `[data-sound]` has `aria-pressed="false"`;
  - `__ctxMade` is 0;
  - no request URL matches `/\/assets\/sound-[^/]+\.js$/`;
  - no `link[rel=modulepreload][href*="/sound-"]` exists.
- "Start muted hides the card and is remembered". Click `[data-enter=off]`. Then:
  - the card is hidden;
  - `localStorage["lap-sound"]` is `"off"`;
  - after a reload the card stays hidden;
  - `__ctxMade` is 0.
- "scrolling past the grid without choosing hides the card but doesn't remember". Scroll to the
  middle of `scam-detection` and wait for `atRest`. The card is hidden and `localStorage["lap-sound"]`
  is null. After a reload at the top the card shows again.
- "the toggle is a button in the header's tab order". Focus `.wordmark`, then press Tab until
  `[data-sound]` is focused (within 5 presses). Its computed `outline-style` is not `none`, and one
  more Tab focuses `.basic-link`.
- "the header fits with the toggle at 320 px". At viewport 320×640, `scrollWidth <= innerWidth`, and
  `[data-sound]`'s box lies inside the header's box.
- "axe passes with the card showing". Use `revealed(page)`, then the suite's `axe(page)` helper.
- "blocked storage still lets the visitor choose". An init script makes `localStorage.getItem` and
  `setItem` throw. Clicking `[data-enter=off]` hides the card, and no `pageerror` fires.

- [ ] **Step 7: Run them to verify they fail**

Run: `npm run build && npx playwright test e2e/sound.spec.ts`
Expected: FAIL: the card never shows and no choice is stored.

- [ ] **Step 8: Implement `switch.ts` (UI only) and the CSS**

`mountSound`:
- On a first visit (`readChoice` is `undefined`), it shows the card.
- `[data-enter=off]` writes `"off"`, hides the card and leaves the toggle unpressed.
- `[data-enter=on]` writes `"on"`, hides the card and presses the toggle. This task loads no audio.
- The card hides, unremembered, once `update` sees chapter index ≥ 1.
- The toggle flips `aria-pressed` and writes the choice.

CSS: the card is fixed at the bottom centre of the grid view, above the phone's map bar, and fades
out with `var(--ease)`. The toggle shows a speaker glyph drawn in CSS: two bars when pressed, a slash
when not.

- [ ] **Step 9: Run the tests**

Run: `npm run build && npx playwright test e2e/sound.spec.ts e2e/lap.spec.ts --grep-invert "the greeting turns the name into each phrase"`
Expected: PASS; read the whole summary (passed, skipped, failed counts).

- [ ] **Step 10: Commit**

```bash
git add -- package.json package-lock.json src/content.ts src/lap/sound/choice.ts src/lap/sound/switch.ts src/lap/render.ts src/lap/lap.css src/lap/main.ts README.md tests/lap-sound-choice.test.ts tests/lap-render.test.ts e2e/sound.spec.ts
git commit -m "Sound starts off: a choice at the grid, remembered, and a toggle in the header"
```

### Task 2: The mix, the cues and the room, as numbers

**Files:**
- Create: `src/lap/sound/mix.ts`, `src/lap/sound/cues.ts`, `src/lap/sound/impulse.ts`
- Test: `tests/lap-sound-mix.test.ts`, `tests/lap-sound-cues.test.ts`, `tests/lap-sound-impulse.test.ts`

**Interfaces:**
- Consumes: `gradeAt(t)` from `src/lap/look/grade.ts` (`{ from, to, blend }`), `chapterAt`, `globalT` from `chapters.ts`, `garageAt` from `garages.ts`, `READING` from `screens.ts`, `isCut`, `WARP` from `look/warp.ts`.
- Produces in `mix.ts`:
  - `type Mood = { cutoff: number; chord: number[]; pulse: number }`.
  - `MOODS: Record<StopId, Mood>` (chords as MIDI note numbers).
  - `moodAt(t: number): Mood`: cutoff and pulse blend by `gradeAt(t).blend`, in log space for the cutoff; the chord is the nearer chapter's (`blend < 0.5 ? from : to`).
  - `speedLift(velocity: number): number`, which is `2 ** (2 * min(1, |velocity| / WARP.fullSpeed))`.
  - `cutoffAt(t, velocity) = min(12000, moodAt(t).cutoff * speedLift(velocity))`.
  - `midiHz(n: number): number`.
- Produces in `cues.ts`:
  - `type Cue = "lights" | "sector" | "verdict" | "garage" | "finish"`.
  - `VERDICT_LOCAL`.
  - `cuesBetween(from: number, to: number, projects: number): Cue[]`.
- Produces in `impulse.ts`: `impulse(sampleRate: number, seconds: number, seed: number): [Float32Array, Float32Array]`.

The values (my call; tuned by ear at the preview):

| Stop | cutoff Hz | chord (MIDI) | pulse |
|---|---|---|---|
| grid | 900 | 45 52 60 64 (A minor) | 0.3 |
| scam-detection | 1500 | 41 48 57 64 (F maj7) | 0.6 |
| resume-analyzer | 800 | 38 45 53 60 (D min7) | 0.6 |
| vehicle-counter | 550 | 36 43 52 59 (C maj7) | 0.7 |
| pit-lane | 1200 | 43 50 59 66 (G maj7) | 0.4 |
| paddock | 2000 | 40 47 55 62 (E min7) | 0.3 |
| contact | 5000 | 45 52 61 64 (A major) | 0.8 |

The cutoffs follow the look: the drizzle-soaked vehicle counter is the most muffled, and the finish
opens up. The lap resolves from A minor at the grid to A major at the finish.

`cuesBetween` rules:
- `"sector"` once when the chapter index differs, cut or not.
- `"lights"` when arriving at chapter 0 from another chapter.
- `"finish"` when arriving at the last chapter from another one.
- Unless the move is a cut (`isCut(from, to)`):
  - `"verdict"` on a forward crossing of `globalT(1, VERDICT_LOCAL)`;
  - `"garage"` when `to` is in the pit lane and `garageAt(to's local, projects)` is ≥ 0 and differs
    from `from`'s.
- Order: sector first, then lights, verdict, garage, finish.

`VERDICT_LOCAL` = `READING["scam-detection"][0] + (36 / 73) * (READING["scam-detection"][1] − READING["scam-detection"][0])`.
That is where the desktop recording's verdict moment starts (frame 36 of 74).

`impulse`:
- Seeded noise (the lap's `random.ts` mulberry generator, if it exports one; otherwise a local one).
- Decay: `(1 − i/n) ** 3`.
- Left and right use different seeds.
- Peak-normalised to 0.5.

- [ ] **Step 1: Write the failing tests**

`tests/lap-sound-mix.test.ts`:
- "each chapter's middle has its own mood": for every stop, `moodAt(globalT(i, 0.5))` equals `MOODS[id]`.
- "the cutoff has no step at a chapter line": the cutoff at 2001 points over [0, 1] never changes by
  more than a factor of 1.06 between neighbours.
- "speed opens the filter, up to four times, capped at 12 kHz":
  - `speedLift(0)` is 1;
  - `speedLift(WARP.fullSpeed)` is 4;
  - `speedLift(-WARP.fullSpeed)` is 4;
  - `cutoffAt(globalT(6, 0.5), WARP.fullSpeed)` is 12000.
- "midi 69 is 440 Hz".

`tests/lap-sound-cues.test.ts`:
- "a steady lap forward sounds each cue once". Stepping `t` from 0 to 1 in 4000 steps with
  `projects = 7`, the concatenated cues count: sector 6, verdict 1, garage 7, finish 1, lights 0.
- "going backwards sounds the sector lines only". From 1 down to 0, the cues are sector 6 and
  lights 1 (arriving back at the grid), with no verdict, garage or finish.
- "a cut sounds one whoosh and the arrival". `cuesBetween(globalT(0, 0.2), globalT(6, 0.1), 7)`
  equals `["sector", "finish"]`, and `cuesBetween(globalT(6, 0.5), globalT(0, 0), 7)` equals
  `["sector", "lights"]`.
- "standing still sounds nothing": `cuesBetween(0.3, 0.3, 7)` is `[]`.
- "the verdict cue matches the recording". Read `public/sequences/scam/manifest.json` with `fs`.
  `VERDICT_LOCAL` equals `READING[...][0] + (desktop.moments[1][0] / (desktop.frames - 1)) * span`
  to within 1e-9.

`tests/lap-sound-impulse.test.ts`:
- "the room decays": the RMS of the last tenth is under a hundredth of the first tenth's.
- "it is the same each time, different left to right": two calls with seed 7 are equal; L ≠ R.
- "it never clips": the peak `|x|` is 0.5.
- "its length is seconds × rate": `impulse(48000, 2.4, 1)[0].length` is 115200.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/lap-sound-mix.test.ts tests/lap-sound-cues.test.ts tests/lap-sound-impulse.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement the three modules.** None imports `@audiorective/*` or touches Web Audio.

- [ ] **Step 4: Run the unit suite**

Run: `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -- src/lap/sound/mix.ts src/lap/sound/cues.ts src/lap/sound/impulse.ts tests/lap-sound-mix.test.ts tests/lap-sound-cues.test.ts tests/lap-sound-impulse.test.ts
git commit -m "The lap's sound as numbers: a mood per chapter, the cues along the lap, a generated room"
```

### Task 3: The engine and the switch

**Files:**
- Create: `src/lap/sound/sound.ts` (the lazy entry: `createSound`), `src/lap/sound/master.ts` (`Room`, `Master`), `src/lap/sound/music.ts` (`Pad`, `Pulse`, `Music`)
- Modify: `src/lap/sound/switch.ts`, `src/lap/main.ts`
- Test: `e2e/sound.spec.ts`

**Interfaces:**
- Consumes: `impulse`, `MOODS`, `midiHz` (Task 2); `Tier` from `tier.ts`.
- Produces `createSound(ctx: AudioContext, tier: Tier): Sound`, with `type Sound = { start(): void; stop(): void; mood(m: Mood): void; cutoff(hz: number): void; play(cue: Cue, strength?: number): void; ui(kind: "click" | "open" | "close"): void; meter(): { level: number; peak: number }; readonly voices: number; readonly chord: number[]; readonly cutoffHz: number }`. `play` and `ui` are no-ops until Task 5.
- Processors (each `extends AudioProcessor`, nodes built before `super()`, ramps anchored with `setValueAtTime(current, now)`):
  - `Pad`: four voices, each two sawtooth oscillators detuned ±7 cents, into a voice gain. Params: `level` (SchedulableParam, default 0.18). Method `chord(midi: number[])` glides every voice with `setTargetAtTime(hz, now, 0.6)`.
  - `Pulse`: holds a `Clock` and `Timeline` at 92 bpm with a 4/4 `LinearBarRuler`. On each beat it schedules a kick (sine 60→40 Hz over 0.12 s, gain envelope 0.25 s). On each eighth it schedules a hat: a shared noise buffer through a 7 kHz highpass, 0.04 s, scaled by the `hat` param. Params: `level` (default 0.3), `hat` (Param, 0–1). Methods `start()`, `stop()`.
  - `Music`: pad and pulse into one `BiquadFilterNode` (lowpass, Q 0.9) bound as `cutoff` (SchedulableParam), then `output`. A `send` GainNode (0.35) taps the filter. Methods `mood(m)` (chord, pulse level) and `cutoff(hz)`, which uses `setTargetAtTime(hz, now, 0.15)` and skips changes under 1%.
  - `Room`: a `ConvolverNode` (`normalize: false`) with `impulse(ctx.sampleRate, tier === "low" ? 1.2 : 2.4, 1)`. It has `input` and `output`.
  - `Master`: `volume` (SchedulableParam on a GainNode, default 0), then a `DynamicsCompressorNode` (threshold −18, knee 6, ratio 3, attack 0.005, release 0.2), then an `AnalyserNode` (fftSize 2048), then the destination. Methods `fade(to: 0 | 1)` (0.25 s linear ramp to 0 or to 0.7) and `meter()`, which reads the RMS and peak of the time-domain buffer.
- The graph, via `createEngine(setup, { context: ctx })` and its `defineGraph`: music → master; music.send → room; room → master; master's analyser → `ctx.destination`.
- The switch, now audible:
  - "Start with sound", or a toggle press to on, does `ctx ??= new AudioContext({ latencyHint: "balanced" }); void ctx.resume();` synchronously in the handler, then `load()`, `createSound(ctx, tier)`, `sound.start()` and `fade(1)`.
  - A press to off does `fade(0)`, then `ctx.suspend()` 0.3 s later.
  - A token makes the last press win.
  - A failed `load()` sets `state = "failed"`, unpresses the toggle, writes nothing and throws nothing.
  - A returning visitor whose choice is `"on"`:
    - sees the toggle pressed;
    - has the chunk prefetched with `load()` after the first frame;
    - gets a one-shot capture listener on `pointerdown`, `pointerup`, `keydown` and `touchend` that
      starts sound the same way. Until then `state` is `"none"`.
  - `visibilitychange` to hidden suspends; back to visible resumes if the toggle is pressed.
  - The debug object (`level`, `peak`, `peakMax`, `cutoff`, `chord`, `voices`, `contexts`, `pads`) is
    refreshed in `update`, at most every 100 ms.

- [ ] **Step 1: Write the failing browser tests** (added to `e2e/sound.spec.ts`)

- "Start with sound plays, in the gesture". An init script:
  - sets `window.__inGesture = true` in a capture-phase `click`, `keydown` and `pointerup` listener
    on `window`;
  - resets it in `queueMicrotask`;
  - wraps `AudioContext` and `AudioContext.prototype.resume` to record `__inGesture` at each call.

  After clicking `[data-enter=on]`, `state` polls to `"running"`, and the recorded constructor and
  first `resume` both saw `true`. `level` polls above 1e-4 within 5 s. `peak` is below 1.
  `localStorage["lap-sound"]` is `"on"`.
- "the toggle stops and restarts the sound". With sound running, click `[data-sound]`: `aria-pressed`
  becomes `"false"`, `state` becomes `"suspended"` within 2 s, and `level` is 0. Click again: it is
  running, and `level` is above 1e-4.
- "a returning visitor's sound waits for their first click or key". Run "Start with sound" and
  reload. The card is hidden, the toggle is pressed and `state` is `"none"`. After
  `page.keyboard.press("Shift")`, `state` polls to `"running"`.
- "rapid toggling ends in the last state with one context". Click `[data-sound]` five times with no
  waits, starting from off. It ends pressed and `running`, with `contexts` 1 and `pads` 1 (one
  set of music, not two).
- "a background tab goes quiet". With sound running, an evaluate overrides
  `document.visibilityState` to `"hidden"` and dispatches `visibilitychange`: the state is
  `"suspended"`. Back to `"visible"`: `"running"`.
- "a failed download leaves the page working, muted". `page.route(/\/assets\/sound-/, r => r.abort())`.
  After clicking `[data-enter=on]`, `state` polls to `"failed"`, the toggle is `"false"`, the card is
  hidden, there is no `pageerror`, and `__lap.frames` still advances on a scroll.
- "blocked storage still plays for the visit". Make storage throw, then "Start with sound": the state
  reaches `"running"` and there is no `pageerror`.

- [ ] **Step 2: Run them to verify they fail**

Run: `npm run build && npx playwright test e2e/sound.spec.ts`
Expected: FAIL (`state` stays `"none"`).

If `level` reads 0 while `state` is `"running"` under Playwright's default `--mute-audio`, rule on it
and ledger the ruling. The meter sits before the destination, so muting the output device should not
zero it.

- [ ] **Step 3: Implement `master.ts`, `music.ts`, `sound.ts` and the switch's audible half**

Hook `main.ts`: `mountSound(document, { tier, load: () => import("./sound/sound") })`.

- [ ] **Step 4: Run the tests**

Run: `npm run build && npm run budget && npx playwright test e2e/sound.spec.ts`
Expected: PASS. The budget is unchanged but for the switch (under +4 KB), and `sound-*.js` is not in
its list.

- [ ] **Step 5: Commit**

```bash
git add -- src/lap/sound/sound.ts src/lap/sound/master.ts src/lap/sound/music.ts src/lap/sound/switch.ts src/lap/main.ts e2e/sound.spec.ts
git commit -m "Sound you can turn on: a pad and a pulse through a room, started in the visitor's gesture"
```

### Task 4: The music follows the lap

**Files:**
- Create: `src/lap/sound/director.ts`
- Modify: `src/lap/sound/sound.ts`, `src/lap/sound/switch.ts`
- Test: `e2e/sound.spec.ts`

**Interfaces:**
- Consumes: `moodAt`, `cutoffAt`, `speedLift` (Task 2); `Sound` (Task 3).
- Produces: `createDirector(sound: Sound, projects: number): { update(s: { t: number; velocity: number }): void; begin(t: number): void }`. `begin` sets the director's start point (no cues for the ground it didn't cover). `update` calls `sound.mood(moodAt(t))` when the chapter mood changes and `sound.cutoff(cutoffAt(t, velocity))` every call. It also sets the pulse's `hat` to `min(1, |velocity| / WARP.fullSpeed)`.
- `switch.update` forwards to the director while `state === "running"`; it calls `begin(t)` once, at the first update after each start or resume.

- [ ] **Step 1: Write the failing browser tests**

- "the filter is the chapter's at rest". With sound running, go to the middle of each of
  `grid`, `scam-detection`, `vehicle-counter` and `contact`, and wait for `atRest`. The polled
  `cutoff` is within 5% of `MOODS[id].cutoff` (500 ms of settling), and `chord` equals
  `MOODS[id].chord`.
- "scrolling fast opens the filter". At the middle of `resume-analyzer`, wheel 600 px every 40 ms for
  1 s. The largest `cutoff` seen meanwhile is above 1.5 × 800, and after `atRest` it falls back
  within 5% of 800.

The test file copies the `MOODS` table it checks, so a change to it fails here too.

- [ ] **Step 2: Run them to verify they fail**

Run: `npm run build && npx playwright test e2e/sound.spec.ts -g "filter"`
Expected: FAIL (the cutoff stays at the grid's 900).

- [ ] **Step 3: Implement the director and hook it in**

- [ ] **Step 4: Run the tests**

Run: `npm run build && npx playwright test e2e/sound.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -- src/lap/sound/director.ts src/lap/sound/sound.ts src/lap/sound/switch.ts e2e/sound.spec.ts
git commit -m "The music follows the lap: each chapter's chord and filter, opened by the scroll speed"
```

### Task 5: The moments and the clicks

**Files:**
- Create: `src/lap/sound/sfx.ts` (`Sfx`, `Ui`)
- Modify: `src/lap/sound/sound.ts`, `src/lap/sound/director.ts`, `src/lap/sound/switch.ts`
- Test: `e2e/sound.spec.ts`

**Interfaces:**
- Consumes: `cuesBetween`, `Cue` (Task 2); `WARP.cooldown`.
- `Sfx extends AudioProcessor`: `play(cue: Cue, strength = 1)`. It builds one-shot nodes per call and disconnects them on `ended`. `voices` counts live ones. Each cue has a minimum gap (sector `WARP.cooldown`, others 1.0 s, on `ctx.currentTime`). Output to master at gain 0.32, with a send to the room at 0.2.
- `Ui extends AudioProcessor`: `click()`, `open()`, `close()`. Output to master at gain 0.03.
- Recipes (my call, tuned by ear at the preview):
  - lights: five 0.08 s sine blips at 880 Hz, 0.5 s apart, then a 55 Hz sine swell (0.6 s up, 0.6 s down);
  - sector: noise through a bandpass sweeping 2500 → 400 Hz over 0.5 s, plus a sine dropping 180 → 90 Hz, panned −0.6 → 0.6, at gain 0.6 × strength;
  - verdict: triangles at 660 and 990 Hz, 0.6 s exponential decay;
  - garage: noise through a 900 Hz bandpass (Q 2), amplitude-modulated at 22 Hz, 0.7 s, gain 0.35;
  - finish: triangle arpeggio at MIDI 69, 73, 76, 0.12 s apart, 1.2 s decay, room send 0.5;
  - click: 3 ms noise burst through a 3 kHz highpass;
  - open: sine 520 → 780 Hz over 0.08 s; close: the reverse.
- The director's `update` passes `cuesBetween(prev, t, projects)` to `sound.play`. Sector strength is `min(1, |velocity| / WARP.fullSpeed)`, or 1 for a cut. `begin(t)` plays `"lights"` when `chapterAt(t).index === 0`.
- The switch counts every played cue in `debug.cues[name]` and listens for clicks on `.hud a, .hud button, .map a, .pill, .pin`, `sheet:open` on dialogs and native `close` on dialogs, calling `sound.ui(...)` while running.

- [ ] **Step 1: Write the failing browser tests**

- "a steady lap forward sounds each moment once". Start with sound at the grid. Scroll to the end in
  steps of `innerHeight / 8` every 120 ms, then wait for `atRest`. `cues` equals
  `{ lights: 1, sector: 6, verdict: 1, garage: n, finish: 1 }`, where n is the count of
  `li[data-garage]`. `peakMax` is below 1.
- "a link straight to a chapter doesn't replay the lap". Load `/?force3d&q=low&still#paddock` with
  the choice stored as `"on"`, then press Shift to start. After 1 s, `cues` has no key above 0.
- "a map link across the lap is one whoosh and the arrival". At the grid with sound on, click the
  map's Finish link. `cues.sector` rises by 1, `cues.finish` by 1, and `verdict` and `garage` stay 0.
- "the one-shot voices are let go". After the forward lap, `voices` polls to 0 within 4 s.
- "sheets and buttons click, quietly". Open the checker's sheet with its button, then press Escape.
  `cues` (where the switch also counts UI sounds as `ui-open`, `ui-close` and `ui-click`) shows at
  least one click, one open and one close.

- [ ] **Step 2: Run them to verify they fail**

Run: `npm run build && npx playwright test e2e/sound.spec.ts -g "moment|replay|whoosh|voices|click"`
Expected: FAIL (`cues` is empty).

- [ ] **Step 3: Implement `sfx.ts`, the cue routing and the UI listeners**

- [ ] **Step 4: Run the tests**

Run: `npm run build && npx playwright test e2e/sound.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -- src/lap/sound/sfx.ts src/lap/sound/sound.ts src/lap/sound/director.ts src/lap/sound/switch.ts e2e/sound.spec.ts
git commit -m "The lap's moments sound: the lights, each sector line, the verdict, the garages, the finish; quiet clicks"
```

### Task 6: The gate, the review and the preview

**Files:**
- Create: `tools/sound-tour.mjs`
- Modify: `README.md` (a "Sound" paragraph: off until chosen, synthesized, where the choice is stored)
- Create: `docs/superpowers/plans/2026-12-17-hot-lap-phase-6-decisions.md`

- [ ] **Step 1: `tools/sound-tour.mjs <baseURL> <outDir>`**

An init script wraps `AudioNode.prototype.connect` so anything connected to a context's destination
also feeds a `MediaStreamAudioDestinationNode`. A `MediaRecorder` records that stream through the same
45 s steady scroll as `tools/lap-tour.mjs`, with sound started at the grid. It writes
`<outDir>/sound-tour.webm` (audio only). No production code changes for it.

- [ ] **Step 2: The whole gate**

Run: `npx vitest run`, `npm run build`, `npm run budget`, `npx playwright test --grep-invert "the greeting turns the name into each phrase"`
Expected: every unit test passes, the budget is under 300 KB, and Playwright exits 0. Read the full
summary: passed, skipped and failed counts.

- [ ] **Step 3: The fresh whole-branch review** (opus), with this plan's Review Focus. Then one fix
pass for the Critical and Important findings, each RED→GREEN, followed by the whole gate again.

- [ ] **Step 4: The preview** in `docs/previews/phase-6/`, not committed:
- `sound-tour.webm` from the GPU browser (`LAP_CHANNEL=msedge`);
- stills of the entry card at 1440×900 and 412×915;
- the header with the toggle on and off.

- [ ] **Step 5: The decision record** (rulings, the review's fixes, deferred minors, measurements: the
sound chunk's gzipped size, the gate counts). Commit it, then delete this plan's workspace.
