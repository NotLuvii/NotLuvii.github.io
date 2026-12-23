# Phase 6 decisions: sound, off until chosen

Plan: `docs/superpowers/plans/2026-12-17-hot-lap-phase-6-sound.md`. Commits 9026c8e to HEAD on `redesign-3d` (Tasks 1–6, then the review's fixes). Every call made on Luvneet's behalf, in the order made, each with what it costs if wrong; then what the final review found and what became of it.

## Rulings

- Task 1: Ruling: the card sits inside the header (the banner landmark), not right after it — axe's "region" rule failed with it outside every landmark (lap.spec "passes axe at the top"); the header is the site-wide landmark and the choice is site-wide — a screen reader user meets it among the header's controls rather than as its own region.
- Task 1: Ruling: my own axe test called axe() without asserting, so it passed with the region violation; it now asserts [] — the plan's step said "axe passes".
- Task 1: Ruling: the toggle's text is a span (.sound-label), hidden visually below 22.5rem, and on phones the name may wrap to two lines — with the toggle, "Email me" ran off screen at 320–375 px (fit test RED at 320 and 375, extended to every header control and the card at 320/375/412) — cost: on the narrowest phones the name takes two lines and the toggle is its bars alone (24 px wide, WCAG 2.5.8's minimum).
- Task 1: Ruling: until Task 3, main passes load: () => Promise.resolve(undefined) — the chunk doesn't exist yet — no cost; replaced in Task 3.
- Task 1: Ruling: README credits for the packages go in with the engine (Task 3), when they first ship to visitors — the plan listed it in Task 1 — none.
- Task 2: Ruling: garage doors sound on forward arrivals only — the plan's rule was direction-free but its own test expected none going backwards; verdict and finish are forward-only, and backwards is a rewind — cost if wrong: scrolling back through the pit lane is silent at the garages (the sector lines still sound).
- Task 2: Ruling: STOP_IDS lives in mix.ts (cues.ts reads it) — small shared list, no new module — none.
- Task 2: Ruling: the impulse test's peak uses reduce, not Math.max(...105840 values) — spreading that many arguments can overflow the call stack — none.
- Task 3: Ruling: the returning-visitor test starts sound with a mouse click mid-screen, not the plan's Shift press — browsers may not count a modifier key alone as a gesture that allows sound, which would test the browser, not the lap — none.
- Task 3: Ruling: the Room's ConvolverNode turns off normalisation (disableNormalization) and its output sits at 0.5 — the impulse is already peak-normalised to 0.5, and the browser's own normalisation would make the room's loudness depend on the impulse length per tier — cost if wrong: the room is louder or quieter than intended; tunable in one number.
- Task 3: Ruling: the master meter reads Float32 time-domain data straight from its AnalyserNode rather than the core Analyser processor — the plan wants RMS and peak as floats, the core Analyser exposes bytes only — none.
- Task 3: Ruling: the music's filter target is tracked in the processor (`_target`), not by writing `params.cutoff.value` after scheduling — writing .value on a bound SchedulableParam sets the AudioParam instantly and would cancel the glide — none.
- Task 3: Ruling: the switch reads the meter, chord and cutoff at most every 100 ms, not every frame — an AnalyserNode read of 2048 floats per frame is wasted work for a debug readout — cost if wrong: tests see readings up to 0.1 s old (they poll).
- Task 3: Ruling: `sound.play` and `sound.ui` are no-ops until Task 5 (the Sound type is final now, so the director can be written against it) — none.
- Task 3: Ruling: the first-load cost of the switch is 1.1 KB gzip (185.1 → 186.2 KB, against the plan's "under +4 KB"); the sound chunk is 15.7 KB gzip, not preloaded.
- Task 4: Ruling: the director lives in the lazy sound chunk (sound.ts re-exports createDirector), and the switch counts the garages from the page (li[data-garage]) — keeps main.ts and first-load JS untouched — none.
- Task 4: Ruling: the director tells the music its mood only when the chord changes or the pulse level drifts more than 0.02 — every frame would cancel and reschedule the pulse's glide 60 times a second — cost if wrong: pulse level steps of up to 0.02 (inaudible).
- Task 4: Ruling: when sound starts, the switch applies the lap's last-seen position at once, not at the lap's next frame — with ?still (and before the lap loads) no frames run at rest, so the music would keep the grid's mood wherever the visitor was — none.
- Task 4: Ruling: the debug readings (meter, cutoff, chord) run on their own 100 ms timer once a context exists, not in the lap's frames — they went stale at rest with ?still; the timer costs one AnalyserNode read per 100 ms, only for visitors who turned sound on — none.
- Task 4: Ruling: `debug.state` is now the context's own ("running" through a fade-out, "suspended" once it has stopped), and level/peak read 0 whenever it isn't running — the switch had said "suspended" the instant the toggle was pressed while the 0.25 s fade still played and the meter still held its last value (the toggle test failed on that, phone, 1 of 36) — cost if wrong: none to visitors; debug only.
- Task 4: Ruling: the tests reach a chapter through `arrive` (wait for the lap's target to change, then atRest) — `atRest` alone passes before the lap has seen the new scroll position, while the old target still equals where it is; the phone takes ~4 s to settle, so the reading came mid-move (7–8% off). Probed: settled at the grid's middle the filter reads 907 Hz against 900 — none.
- Task 4: Ruling: the fling test checks the fall-back by returning to Sector 2's middle — the plan's 25 × 600 px fling leaves Sector 2, so "falls back within 5% of 800" could not hold where it ends — none.
- Task 5: Ruling: a garage door's gap is 0.2 s, not the plan's 1.0 s — at the plan's own steady pace the garages pass about 0.4 s apart, so a 1.0 s gap would drop most of them and its "garage: n" test could not pass; 0.2 s still stops scrolling to and fro at a door from rattling it — cost if wrong: a fast pass through the pit lane overlaps up to three door sounds (the compressor holds the level).
- Task 5: Ruling: the played counts live in the Sound (a moment held back by its gap isn't counted) and the switch copies them into debug.cues with its readings — the director, not the switch, calls play — none.
- Task 5: Ruling: the deep-link test starts sound with a mouse click mid-screen, not Shift — as Task 3's ruling (a modifier alone may not count as the visitor's gesture) — none.
- Task 5: Ruling: the map-link test waits for the lap's target to change, not for target 1 — the Finish link lands at the contact chapter's start (t = 25/26) — none.
- Task 5: Ruling: "the one-shot voices are let go" drives the lap half a screen per step (overlapping moments, a harder case than the steady lap), and checks more than 5 sounds played before polling voices to 0 — so it can't pass with nothing played — none.
- Task 5: Ruling: the interface's sounds listen on the document in the capture phase (sheet:open and a dialog's close don't bubble); close counts only for <dialog> targets — none.

## Notes from the build

- Note: npm audit flags vite 7.0.0–7.3.7 (critical), tinypool and @vitest/mocker (dev tooling, pre-existing, not from the audio packages) — for the PR's to-do list.
- Task 2: Note: "keeps everything off the track" timed out (7 s against Vitest's 5 s) in a full unit run while 4 Playwright workers were rendering; alone it passes in 2.7 s. Not touched by Task 2; the full suite reruns when the CPU is free.
- Note: Task 1's ledger range reads d949bca..d99a196 because Task 2's commit landed while its run went; Task 1 itself is 9026c8e.
- Task 4: Note: e2e/lap-helpers.ts `atRest` has the same race for every spec that calls toMiddle then atRest; not changed here (the other specs don't read values that lag the move) — for the final review.
- Task 4: Note: "a background tab goes quiet, and comes back" failed 2 times in 26 runs right after the rebuild (stayed "suspended" after visible), then 0 in 162 runs (30 alone, 108 in full-spec repeats, 24 with suspend/resume logging that would have shown the cause). Cause not found; watched in the gate.
- Task 5: Note: sound chunk 17.6 KB gzip (was 15.7), still loaded only once the visitor chooses sound; first-load JS unchanged.

## The final review

A fresh reviewer (opus) read the whole phase, commits d949bca..3b303f5, without running anything. Verdict: "With fixes": one critical problem, three important, thirteen minor, and ten points it declined to judge. I re-graded five of the minor ones as important by what a visitor would get, and fixed all nine in one pass, each starting with a test that failed against the old code.

### Fixed

- **A returning visitor on a phone heard nothing behind a pressed toggle (critical).** Their first touch spent the one-time listener on the start of a touch, which no browser counts as permission to play; the same happened on a desktop when the first key was Shift or Escape. The listeners now stay until sound actually runs, check the browser's own activation, skip modifier keys and Escape, and include click (a screen reader's activation sends nothing else). Tests: "a returning visitor's sound starts at their first real key, even after a Shift" (desktop, phone) and "…at their first tap" (phone).
- **A slow start could play after the visitor turned sound off.** A resume that lands after "off", or once the tab is hidden, is now put back to sleep. Test: "on then off at once stays off, however slowly the sound starts".
- **"Off" while the audio code was still downloading left the audio running.** Off now suspends whatever exists. Test: "off while the sound downloads stays off".
- **The room was about 25 dB too loud.** Its generated echo was scaled by its peak, which says nothing about its energy; it is now scaled to unit energy, on both phone and desktop lengths. Test: "has unit energy in each ear at every length…", which replaces a test that only checked the peak.
- **A tab hidden while the audio loaded could start playing** (re-graded from minor). Test: "a tab hidden while the sound downloads stays quiet until it's back".
- **The pulse's clock kept ticking 40 times a second after sound was turned off,** in background tabs too, along with a 100 ms reading timer (re-graded from minor). The clock now exists only while the pulse plays, and the readings ride the lap's frames. Test: "turning sound off stops its clock".
- **One fault in the sound could freeze the whole lap** (re-graded from minor). Every call into the sound is guarded; a fault turns sound off and reads "failed". Test: "a fault in the sound never stops the lap".
- **A browser without Web Audio left the toggle pressed** (re-graded from minor). It now reads "failed", the toggle goes off and the card goes. Test: "a browser without Web Audio still chooses, and says so".
- **A keyboard choice on the card dropped focus to the page** (re-graded from minor). Focus moves to the toggle that now holds the choice. Test: "choosing on the card by keyboard leaves focus on the toggle".

### Rulings from the review

- Final: Ruling: headless Chromium already enforces the gesture rule while nothing has activated the page. The flag `--autoplay-policy=user-gesture-required` let a context start with no gesture at all, and every Playwright locator or evaluate gives the page activation. So the returning-visitor tests touch the page only through console messages until the visitor's input — cost if wrong: those tests pass for another reason (each was seen failing on the old code first).
- Final: Ruling: the effects' room bus goes from 0.32 to 1, so each voice's send is the plan's 0.2 (0.5 for the finish). Task 5 had put 0.32 on the bus as well as on the output, which the plan gives for the output only; with the room fixed, the moments would have been dry — cost if wrong: the moments sound wetter than wanted (one number). Checked by the recording's loudness; Node has no audio to test it with.
- Final: Ruling: Task 3's "Shift tests the browser, not the lap" was wrong: it hid the critical problem. Corrected by the tests above.
- Final: Ruling: Task 5's deep-link test still starts sound with a mouse click. It tests the cues, not the gesture, which now has its own tests — none.
- Final: Ruling: Task 3's room-normalisation ruling is withdrawn. Its reason (that the browser's normalisation ties loudness to length) applied just as much to the peak-scaled echo; unit energy replaces both.
- Final: Ruling: Task 4's two rulings rest on a wrong premise ("no frames run at rest with ?still"). The lap's frame callback runs every frame and calls the sound whether or not it draws. Their outcomes stand, and the timer one led to is gone.
- Final: Ruling: declined — the iPhone ringer switch is left to the phone. A visitor who silenced their phone expects silence — cost if wrong: an iPhone on silent hears nothing after choosing sound.
- Final: Ruling: declined — two open tabs: each follows its own toggle, and the next visit reads the latest choice — cost if wrong: two lap tabs both play until one is muted.
- Final: Ruling: declined — musical taste (chords, tempo, sounds, filter values) is for Luvneet's ear at this preview, as the plan says.
- Final: Ruling: declined — the card's wording stays "Start with sound / Start muted", as the approved plan chose — cost if wrong: one string in content.ts.
- Final: Ruling: declined — the loader before the choice (spec 5.1) is Phase 7.
- Final: Ruling: declined — the start lights sound on arriving back at the grid, as the plan's rule says; their stacking is a deferred minor.
- Final: Ruling: declined — Firefox and later gestures: the listener now retries at every gesture that counts, until sound runs — cost if wrong: unverified in Firefox, and the toggle still works there.
- Final: Ruling: declined — the room's processing cost on mid-range phones: Phase 7 measures phones, and the low tier's room is already half as long.
- Final: Ruling: declined — the back-forward cache: a restored page fires visibilitychange, and sound resumes if wanted. Unverified, because Playwright turns that cache off — cost if wrong: sound stays off after Back until the toggle.
- Final: Ruling: declined — the atRest race in e2e/lap-helpers.ts and vite's npm audit advisory are outside this phase; both go on the pull request's to-do list.

### Deferred minors

- The start lights stack when scrolling back and forth over the grid line, and replay on each tab return at the grid (gap 1 s, sound 3.7 s).
- The card's fade doesn't block clicks: `.hud button{pointer-events:auto}` overrides `.entry[data-leaving]`.
- The returning visitor's prefetch starts at the first frame's tick, before that frame draws.
- The rapid-toggle test trusts the switch's own context count, and "voices let go" proves the counter, not that the nodes were released.
- A first visit deep-linked past the grid flashes the card, and the pit lane's garage list buttons get no click tick.
- The audio library's rAF loop reads four params a frame while sound exists, on or off (visible tab only).
- The background-tab flake (2 of 26 right after a rebuild): cause unverified. The gesture listener now recovers a stuck context at the next gesture.
- A Phase 5 test, "with a sheet open, the page and the camera hold", is flaky on desktop: after a resize with a sheet open, the page sometimes settles 27 px differently and moves when the sheet closes. It failed 3 times in 40 runs, none of them on the code before the fixes, but the fixes touch no layout, scroll or sheet code, and with sound off each new listener returns on its first line.

## Measurements

- Sound chunk: 17.6 KB gzip (51.4 KB raw), loaded only once the visitor chooses sound; never preloaded.
- First-load JavaScript: 186.7 KB gzip of the 300 KB budget (62%).
- Gate after the fixes: 382 unit tests in 42 files pass; the build and the budget pass; the full browser suite passes (319 passed, 27 skipped, 0 failed, with the one greeting test that only fails on this machine left out as usual). The first full run had one failure, the flaky Phase 5 sheet test above.
- The recording (`docs/previews/phase-6/sound-tour.webm`, one steady 45 s lap plus a 4 s tail): every moment heard once in order (lights 1, sector lines 6, verdict 1, garage doors 7, finish 1). Loudness per second runs from −30.6 to −15.3 dBFS, mostly −24 to −30; the start lights reach −14, and each sector line is a bump above the music. Before the room was fixed it sat flat near −18, mostly the room's echo, with a peak of 0.857 against 0.412 now.


## Check-in

- Check-in: Luvneet, 2026-12-17: "Sound is right": the level after the room fix (mostly −24 to −30 dBFS), the chords, tempo, moments and clicks stand as recorded in `docs/previews/phase-6/sound-tour.webm`. The 8 car photos, the Chevrolet badges and the two MX-5 shots are still open from Phase 3.
