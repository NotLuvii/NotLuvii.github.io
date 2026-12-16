# Reference notes: ysuriadesign.co

Studied on 15 December 2026 in a desktop browser (1024 × 768, DPR 1), entered muted, scrolled end to
end, with the DOM, CSS, network requests and the production bundle read directly. These notes cover
**techniques** worth learning from. Nothing here is to be copied: not its figure, rocks, egg, door or
red cross, not its words ("One person. One thread.", chapter names, "Tying the thread"), not its
music, its accent red, its layout (title bottom-left, index top-right) or its concept.

## What it is, in numbers

| | |
|---|---|
| Engine | Three.js r186, hand-written passes (no `postprocessing` or `EffectComposer`) |
| JavaScript | one bundle, 1.03 MB raw, **292 KB gzip** (Three is barely tree-shaken) |
| CSS / font | 25 KB raw, 6.6 KB gzip / one variable woff, 40 KB, preloaded |
| 3D models | **one GLB** (`figure.v2.glb`, 1.9 MB, the person). Everything else is procedural |
| Other media | work covers as WebP/WebM (37–105 KB), one 850 KB MP4 loop, a 3.8 MB MP3 |
| Scroll track | `#scroll`, 19,430 px tall: about 25 viewports for 6 chapters |
| First paint | 3.46 s in my session (no throttling) |
| JS heap | about 66 MB after a full pass |

The big lesson: **the worlds are shaders, not downloads.** Terrain, rocks (bump, crack and cavity
uniforms), grass, dust and debris (instanced, 3.5k–18k each), the sky (gradient + nebula noise + stars),
mist (half-res raymarch) and a pointer "liquid" height field are all generated on the GPU. The only
heavy file is the one thing that can't be procedural: the person.

## Scroll → story

- **Progress.** `scrollTarget = clamp(scrollY / (track.offsetHeight − innerHeight), 0, 1)`, read on a
  passive `scroll` listener. Each frame: `scroll = damp(scroll, scrollTarget, 2.6, dt)` where
  `damp(a, b, k, dt) = lerp(a, b, 1 − e^(−k·dt))`. Frame-rate independent, never overshoots.
  `scrollVel = Δscroll / dt` is kept for effects. Native scrolling, no scroll-jacking library.
- **Camera path.** A list of keys, each with position, look-at, focus point, up, `fov`, `roll`, a
  scene value `f`, `flash`, `flashColor`, `letterbox` and a few framing scalars. Position, look and
  focus go through Catmull-Rom curves (`CatmullRomCurve3`); `fov`, `roll` and the framing scalars use
  a scalar Catmull-Rom; one value uses monotone PCHIP so it never overshoots. `sample(s)` returns the
  whole camera state for a fractional key index.
- **Chapters from the path.** `f` (scene index) is interpolated linearly between keys, so the grade
  and lighting blend across a boundary. Chapter jump targets are found at load by sampling the path
  every 0.01 and recording where `round(f)` changes; the chapter links scroll to those.
- **Pointer.** A critically damped spring (stiffness 16, damping ratio 1, sub-stepped at 240 Hz) adds
  a little yaw (0.04) and pitch (0.024). "Energy" from pointer speed decays and feeds some effects.
  On touch the target relaxes to centre after 2.5 s idle.

## The look: one composite pass

Order of work each frame:

1. Scene → float render target with MSAA (4×, 0 on low) and a depth texture. Canvas itself is
   created with `antialias: false`, `alpha: false`, `stencil: false`, `powerPreference: high-performance`.
   `renderer.toneMapping = NoToneMapping`: tone mapping happens in the composite, after bloom.
2. Circle-of-confusion from depth → bokeh blur (`uFocus`, `uAperture`, near/far max radius; radius 7 on
   low, 10–11 otherwise).
3. Bloom: 6-level mip chain. Downsample is the 13-tap "Call of Duty" filter with a soft-knee threshold
   on the first level; upsample is a 3 × 3 tent.
4. Streaks: a 15-tap horizontal Gaussian over thresholded colour (anamorphic flare), tinted.
5. Lens dirt: a 512 px texture **painted at load on a 2D canvas** (soft blobs, specks, a few smears),
   multiplied by the bloom so it only shows where light is.
6. Composite shader:
   - barrel lens distortion and a slow fbm wobble of the UVs;
   - **chromatic aberration** by sampling R and B at scaled UVs (`1 ± ca`);
   - **the warp**: when `uSpeed` (from scroll velocity) passes 0.0015, an 8-tap radial zoom blur toward
     the centre. Scene changes hide inside this plus a full-frame `flash` mix to a key's colour;
   - add bloom, tinted streaks, dirt; exposure;
   - fitted ACES (`RRTAndODTFit` with the input/output matrices), then sRGB;
   - **grade**: lift and gain, saturation, contrast, tint, all uniforms driven per chapter;
   - vignette (`smoothstep(1.35, 0.15, r)`), letterbox bars (`uLetterbox` from the key);
   - film grain from a hash, re-seeded each frame, **stronger in the shadows** (`× (0.5 + 0.5(1 − L))`);
   - ±0.5/255 dither to kill banding.

Other renderer habits: `shadowMap.autoUpdate = false` (shadows re-rendered only when needed),
`transmissionResolutionScale = 0.6`, `checkShaderErrors = false` in production, an environment map from
`PMREMGenerator.fromScene` of a tiny procedural room, exponential fog plus custom height fog.

## Quality tiers and debug flags

```js
low  if ?q=low, or (pointer: coarse and min(innerWidth, innerHeight) < 700)
       maxDpr 1, msaa 0, ~3.5k particles, shadow 1024, DoF radius 7, no AO
med  default: maxDpr 1.5, msaa 4, ~9–12k particles, shadow 2048, AO 12 samples
high ?q=high: maxDpr 2, more particles, AO 16 samples
```

There is no runtime GPU benchmark or FPS-based downgrade; the tier is chosen once at boot.
Pixel ratio is `min(devicePixelRatio, tier.maxDpr)`.

| Flag | Effect |
|---|---|
| `?s=<key>` | jumps to a fractional key index (`window.__jump`) |
| `?q=low\|high` | forces a tier |
| `?clean` | adds `html.clean`, which hides `#ui` and `#cursor` (for captures) |
| `?perf` | logs boot milestones with timestamps (`[boot] noise baked 812ms`) |

## Sound

- Entry screen: "Enter with sound" / "Enter muted"; choice stored in `localStorage` (`ot-sound`) and
  reflected in a header toggle.
- Graph: master gain → low-pass (20 kHz) → compressor (−20 dB, ratio 3, soft knee) → output. A
  convolver reverb uses an impulse **generated from decaying noise** (4.2 s), no file.
- Music is an `<audio>` element through `createMediaElementSource` → a low-pass whose cutoff is set
  **per chapter** from a table (480, 850, 1700, 520, 1300, 2400, 15000 Hz) → a peaking EQ at 900 Hz.
  So each world sounds muffled or open to match its look.
- Story SFX are synthesized with oscillators for named moments (`seam`, `lift`, `eyes`, `door`), each
  fired once.
- Weak spot: the 3.8 MB MP3 downloads at load **even when entering muted**.

## The interface

- One typeface (a variable sans, weights 200–500), warm off-white ink `#f2eee7` with 62 % and 28 % alpha
  steps, a hairline colour at 18 %, black ground, one accent.
- **One easing curve** for everything, `cubic-bezier(.2, .7, .1, 1)`, durations mostly 0.25–0.6 s.
- Text reveals: per-character spans that fade in from `blur(8–10px)` with a small rise.
- Always visible: name (home link), sound toggle, chapter counter `02 / 06`, a thin progress rail,
  the chapter index, "Book a call", "Visit basic portfolio", a social link, a "Scroll" hint at the start.
- Custom cursor (`cursor: none` on fine pointers) that grows over targets; small labels pinned to 3D
  points (projected each frame) name what you're looking at.
- Loader: a short phrase and a 0–100 counter, then the two entry buttons.
- Work: four projects, one at a time, each a `button` labelled "Name, disciplines. View work".
  The modal is `role="dialog" aria-modal="true" aria-labelledby`, with prev / next / close, a cover
  image and short WebM loops, and a per-project colour (`--pc`) in the backdrop's radial gradient.
- Footer: email, "Book a call", links, "Begin again ↑".

## Where we should do better

- **Reduced motion.** Its CSS only stops the text transitions; the 3D still flies. We send
  `prefers-reduced-motion` straight to the basic page.
- **Focus.** Opening a project dialog left focus on `<body>` in my check. Ours moves focus in, traps it,
  restores it on close, and closes on Esc.
- **No JavaScript.** Its chapter headings are in the DOM, but the content isn't a readable page without
  the canvas. Ours stays fully written at build time.
- **Muted means no audio download.** Fetch music only after "Enter with sound".
- **First paint.** 3.46 s here; the budget for us is under 3 s on a mid-range phone. One bundle
  holding all of Three is the main cost: split per chapter, import only what we use.
- **Numbers in the text.** Anything that counts up must already be the real number in the HTML.

## Techniques to borrow, in short

1. Native scroll over a tall track, read as a 0–1 value, damped exponentially.
2. A keyframed camera with Catmull-Rom position / look / focus and per-key scalars (fov, roll, scene
   index, flash, letterbox), sampled by fractional key index.
3. Scene index interpolated along the path, driving a per-chapter grade that blends at boundaries.
4. Hide cuts in velocity-driven radial blur + chromatic split + a flash.
5. Hand-rolled post chain: DoF → mip bloom → anamorphic streak → canvas-painted dirt → ACES → grade →
   vignette → shadow-weighted grain → dither.
6. Procedural worlds over downloaded ones; one hero model, compressed.
7. Tiers chosen at boot from pointer type and screen size, overridable by `?q=`; DPR cap per tier.
8. `?s=`, `?clean`, `?perf` flags from day one.
9. Web Audio master chain with a generated reverb, a per-chapter music filter, and oscillator SFX.
10. A quiet, single-typeface UI with one easing curve and blur-fade reveals.
