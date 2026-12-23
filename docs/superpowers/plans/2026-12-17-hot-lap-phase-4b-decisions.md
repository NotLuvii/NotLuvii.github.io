# Phase 4b decisions: life, atmosphere, real surfaces and seamless chapters

Plan: `docs/superpowers/plans/2026-12-17-hot-lap-phase-4b-life.md`. Commits 751fe85, 3c41fdb and 8c83a0e on `redesign-3d`. Every call made on Luvneet's behalf, in the order made, each with what it costs if wrong; then what the final review found and what became of it.

## Rulings

- Task 1: complete (commits 09dbed1..751fe85, tests: npx vitest run → exit 0 — 288 passed (log: t1-unit.log)). Ruling: normals capped at 512 px and UASTC with RDO — 1024 UASTC normals put the set at 3.6–4 MB, over its 3 MB budget — asphalt bumps slightly softer up close. Ruling: README credit rows now say "Luvneet's own" instead of "His own" — pronouns aren't stated — none.
- Task 2: Ruling: the browser tests open the lap with ?still by default (LAP, MED, look's open()); only the tests of life at rest open it live — constant 30 fps drawing under software GL slowed the suite into timeouts (16 failures, 13 min) and made pixel comparisons move between reads — cost if wrong: ambient drawing is exercised only by its own tests (rest frames, hidden tab, grain alive, world moves at rest).
- Task 2: Ruling: resting frames wait until the loading settles (props, photos, then surfaces) — a weak device spends its first seconds on what it fetches — cost if wrong: no life at rest for the first few seconds after load.
- Task 2: Ruling: a frame's cost counts the GPU's share (how late the next frame comes past the refresh), and one frame counts at most 250 ms (frameCost, MAX_COST) — the CPU time alone missed GPU-bound software rendering; one texture-upload stall held resting frames back for seconds — cost if wrong: on a very slow device resting frames come once a second.
- Task 3: Ruling: "each chapter has its own colour" accepts a sliver (<2%) of blend at a chapter's middle — with centre-to-centre blending the grade is pure only at the exact middle, and the nearest keyframe isn't exactly there — cost if wrong: none for the reader.
- Task 4: Ruling: mist alpha 0.26 and colour fog×2.6 + lamp×0.04 (the plan left them open) — at 0.18 the mist didn't show in GPU stills — cost if wrong: mist a little strong; tune at the check-in.
- Task 2–4: Ruling: one commit for Tasks 2, 3 and 4 — their changes share files (main.ts, world/index.ts, dressing.ts, surface.ts, e2e specs) and were verified together: unit 314/314, e2e 189 passed / 9 skipped (t4-e2e.log) — cost if wrong: the history doesn't split the three.
- Task 5: Ruling: the racing line texture is nearest-filtered and the shader blends neighbouring texels itself — linear filtering of float textures isn't guaranteed on phones — cost if wrong: two texture reads per road pixel instead of one.
- Task 5: Ruling: the asphalt replaces the road's (and the pit lane's) material only when its colour map arrived — with the textures blocked, the road kept a blank material — cost if wrong: none.
- Task 5: Ruling: the lamp reflections are anisotropic GGX (tight across the view, long along it) and the six nearest lamps also light the asphalt diffusely (0.6) — the plan's isotropic GGX put every reflection just below the frame, and the asphalt's grain was invisible outside the lamps — cost if wrong: a slightly brighter road near lamps; the contrast tests guard the text.
- Task 5: Ruling: wet patch edges smoothstep(wetAt−0.03, wetAt+0.09) — at ±0.04 they read as spills — cost if wrong: none.
- Task 5: Ruling: the night sky is the asphalt's envMap (road and pit lane, intensity 0.35), not scene.environment — lighting every standard material with it cost ~20% of a frame (software renderer: 0.6 s → 0.45–0.5 s without it) for light no one could see outside the wet asphalt; LapDebug.surfaceMaps() lists the road's maps including envMap — cost if wrong: barriers, props and ground don't pick up the sky's faint reflections.
- Task 5: Ruling: the shared noise hashes without sine (Hoskins hash12), and fbm takes an octave count: mist 3, clouds 4, wet patches 3 — cheaper on phones and software renderers — cost if wrong: slightly softer mist/clouds; wet coverage a little smaller.
- Task 5: Ruling: the six nearest lamps are put into camera space on the CPU in each asphalt mesh's onBeforeRender (uViewLamps), not per pixel — cost if wrong: none.
- Task 5: Ruling: one decoding worker for the surfaces (KTX2Loader.setWorkerLimit(1)) — four workers took the CPU from the frames while the reader scrolls — cost if wrong: the surfaces take a second or two longer to arrive.
- Task 5: Ruling: the sweep tests (End/Home, the two large-screen HUD sweeps) wait for the loading to settle first; End/Home waits 25 s per step (120 s test); the draw-budget and leak sweeps get 180 s — they check where the camera lands and what is counted, not speed, and under four software-rendered pages at once they had crept to their limits (q=med budget 66 s → 78 s → over 90 s) — cost if wrong: a real slowdown in those paths would show only in the GPU frame times, not these tests.
- Final: Ruling: PMREM's own shader compile and filtering still run synchronously once when the night sky arrives (before the swap) — three offers no async path for PMREM; it happens once, seconds after load — cost if wrong: one hitch of tens of ms on a phone as the sky arrives.
- Final: Ruling: stars kept as a Points object with their own shader (the plan said the sky would draw them) — a per-pixel star field in the sky shader costs every sky pixel and aliases; Points cost one draw call — cost if wrong: one extra call; stars don't scale with the pixel ratio (deferred minor).
- Final: Ruling: the restore of the night sky lives in surfaces.ts, not stage.ts; loadSurfaces takes no scene; the HDRI is moonless_golf.hdr, not night.hdr — reviewer agreed — cost if wrong: none.
- Final: Ruling: (declined) WCAG 2.2.2 pause control for the motion at rest — the basic page, one click away on every screen, is the conforming alternate version; reduced motion goes there at load — cost if wrong: an audit flags 2.2.2 on the 3D page; Phase 5 can add a pause.
- Final: Ruling: (declined) WCAG 2.3.1 flashes — the failing floodlights are a few pixels each; the warp flash is a 12% tint at most every 0.6 s (under 3 a second) — cost if wrong: an audit asks for a measurement.
- Final: Ruling: (declined) look tuning per chapter — Luvneet's check-in — cost if wrong: none.
- Final: Ruling: (declined) ~2 MB of textures on phones and metered connections — Phase 7's per-chapter loading — cost if wrong: phones download them now.
- Final: Ruling: (declined) battery and heat of 30 fps at rest — chosen in answer to the owner's notes; Phase 7 measures on a phone — cost if wrong: a warm phone on a long visit.
- Final: Ruling: (declined) real frame rates on a mid-range Android and an integrated-GPU laptop — Phase 7 and the PR — cost if wrong: the low tier misses 30 fps until then.
- Final: Ruling: (declined) Poly Haven author names — CC0, no attribution required; names came from Poly Haven's API at download — cost if wrong: a misnamed credit.
- Final: Ruling: (declined) tools/textures.mjs without pinned hashes — a dev-time tool — cost if wrong: a re-run picks up a changed upstream file.
- Final: Ruling: (declined) the spec's asset table not amended — the README carries the credits, as the plan requires — cost if wrong: the spec lags.
- Final: Ruling: (declined) the budget not rebuilt by the reviewer — rerun in the gate after the fixes — cost if wrong: none.
- Final: Ruling: (declined) the greeting test, the earlier skips, the untracked docs/previews — outside the range — cost if wrong: none.

## Final review and fixes

- Final review: opus, whole range 09dbed1..3c41fdb — no Critical; 5 Important; 14 Minor. Re-graded by effect: the loading-wait cap (reviewer's Minor #6) raised to Important (on a slow phone connection the lap sits frozen for tens of seconds, the "too static" note itself).
- Final: fixed drizzle and dust scrambling on every chapter blend (offset was uFall × absolute time) — the shader now reads uFallen, metres fallen, added up frame by frame in World.mood — "lets the drizzle fall on smoothly through a chapter change, however long the page has been open" RED (2340 m in one frame) → GREEN.
- Final: fixed life at rest halving on phones that hold 30 fps — REST_SHARE 0.25 → 0.5 — "keeps 30 frames a second at rest on a device that holds 30 while moving" RED (15) → GREEN; the 80 ms test now expects 160 ms spacing.
- Final: fixed the life at rest waiting forever on the loading — restReady(settled, sinceFirstFrame): settled, or 8 s after the first frame — unit test RED → GREEN; e2e "with the textures never answering, the lap still comes alive at rest within about 8 seconds" (mutation: cap disabled → fails).
- Final: fixed shader compiles mid-frame when the surfaces swap in — loadSurfaces now loads the textures and the night sky together, builds the asphalt with its envMap and copies of the concrete and ground materials, compiles them on stand-in meshes (stage.compile), then swaps all at once and disposes the replaced materials; stage.compile now binds the look's scene target while compiling (it compiled for the screen's sRGB output, so the props' pre-compile was also wasted) — e2e "the surfaces arrive with their shaders compiled: the first frame with them compiles none" RED (3) → GREEN.
- Final: fixed the context-loss test not proving the night sky comes back — LapDebug.sky() (the envMap's uuid) must change across a restore — mutation (no restore listener) → fails; restored → passes.
- Final: fixed the contrast test sampling only time 0 — ?time=<s> flag (clock starts there; held with ?still); a fifth contrast run at q=med 41.3 s in, both devices — flag unit test RED → GREEN; e2e "?time starts the clock there" (mutation: flag ignored → fails); 41.3 s vs 0 s differ in 1.5% of channels by > 8 (the mist, drizzle and flicker are subtle).
- Final: fix pass committed 8c83a0e — suite: vitest 323/323 (fix-unit.log); e2e 201 passed, 9 skipped, 0 failed (fix-e2e.log); budget 180.4 KB / 300.
- Final: GPU time per frame after the fix pass, RTX 4070 via Edge, from #scam-detection (median / p95, ms): med 1440x900 rest 3.06/3.97, same view redrawn every refresh 1.11/2.78, moving 1.14/3.24; high 1440x900@2 rest 7.47/10.56, every refresh 2.90/5.03, moving 2.96/5.29; low 412x915 rest 0.26/0.45, moving 0.22/0.67. Rest costs more only because the GPU clocks down between 30 fps frames (redrawn every refresh it costs what moving does).

## Deferred minors

- coming back to a hidden tab counts the gap as one frame's cost, so ~0.6 s of choppy resting frames.
- the flicker's GLSL hash uses sin and differs from its JS mirror; the asphalt's glints from a failing lamp don't flicker.
- the six-nearest-lamps set pops lamp light and glints on and off (mostly inside the fog).
- the 1.5 m mist layer, near eye height, may shimmer as a band at the horizon (check in the stills).
- each mist layer draws twice (DoubleSide + transparent); FrontSide would do.
- stars no longer scale with the pixel ratio (smaller at 2×, larger at low).
- the mist's shader lacks tone mapping and colour-space chunks, so it shows darker on the no-passes path (fx=none, GPUs without half-float targets).
- the e2e "never more than 30 frames a second" can't fail under software rendering; the unit tests carry it.
- the generated asphalt texture and the HDR source stay on the GPU after the swap.
- the sky's 4-octave noise runs on every pixel because it draws first; drawing it after the opaque objects would skip covered pixels.
- turning on reduced motion mid-visit doesn't stop the motion at rest (the gate checks at load).
- the lens drift is a slow shift, not the wobble its comment says.
- the README's transcoder row says it decodes "the KTX2 photos" only; nearestHeads allocates and sorts every moving frame.

## Measurements

- Before the fixes: Task 6: GPU time per frame, RTX 4070 via Edge (EXT_disjoint_timer_query_webgl2), from #scam-detection: med 1440x900 rest median 4.73 ms / p95 13.17, moving 1.63 / 4.07; high 1440x900@2 rest 9.42 / 15.39, moving 2.84 / 4.57; low 412x915 rest 0.97 / 3.09, moving 1.15 / 4.46 (Phase 4: med 2.8–3.8 median, high@2 5.4–6.5).
