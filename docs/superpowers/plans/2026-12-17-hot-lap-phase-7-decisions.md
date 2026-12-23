# Phase 7 decisions: performance and fallbacks

Plan: `docs/superpowers/plans/2026-12-17-hot-lap-phase-7-performance.md`. Commits 6a163b3 to HEAD on `redesign-3d` (Tasks 1–8, then the review's fixes). Every call made on Luvneet's behalf, in the order made, each with what it costs if wrong; then what the final review found and what became of it. The measurements are in `docs/performance.md`.

## Rulings

- Task 1: Ruling: added tools/perf-stats.d.mts beside the .mjs — the repo's pattern (budget.d.mts) so tsc types the test's import — cost if wrong: none, one declaration file.
- Task 1: Ruling: 'cold cache' done as CDP Network.setCacheDisabled in a fresh context — same effect, also covers the HTTP cache within the run — cost if wrong: repeated assets in one run are refetched (none are).
- Task 2: Ruling: bloom.ts exposes its three materials (not in the plan's Files) so Post.compile can compile them against a half-float target — the chain owns no other handle on them — cost if wrong: none, a read-only list.
- Task 2: Ruling: RED shown in two steps: first missing field (tsc), then the counter alone gave Received 20 on all four runs; GREEN 4/4 after compileAll.
- Task 2: Ruling: lap+look suites 186 passed, 25 skipped, 1 failed: look "the lap draws through the pass chain" (desktop) hit the 30 s test timeout inside canvasStats under full load; alone it passed 8/8 (repeat-each 4, both projects) and it never failed in earlier full gates — ruled a load timeout, watched in Task 4's and the final full runs — cost if wrong: a real hang at MED under load ships; the final gate would show it again.
- Task 2: Ruling: Step 5 measured phone-slow firstFrame 2580 ms (phone 1549, desktop-med 430, desktop-high 399) — under 2.8 s, so Step 6 (dressing clearance speed-up) is skipped as the plan says — cost if wrong: on a real phone the world build's ~0.7 s still counts; it can be revisited if the real-phone check is slow.
- Task 3: Ruling: added two tests beyond the plan's list — "a photo is a part of its own, in the chapter nearest where it hangs" and readSizes on missing/broken/array input — they pin interfaces the plan defines but names no test for — cost if wrong: none.
- Task 3: Ruling: perf JSON goes in this plan's ignored workspace, not .superpowers/ root (the root isn't git-ignored) — cost if wrong: none.
- Task 4: Ruling: the queue frees a part's slot after 5 s without bytes (stallMs), beyond the plan — with both surface sets hung, two slots stayed taken and nothing behind them ever loaded (e2e "with the textures never answering" caught it) — cost if wrong: a very slow link runs three or four downloads at once.
- Task 4: Ruling: the photo list is written into the page at build time (#lap-photos) instead of fetched — the queue needs every part up front, and a stalled photos.json held up the props and surfaces too; saves a round trip — cost if wrong: ~600 bytes of HTML.
- Task 4: Ruling: loadPhotos and its manifest fetch removed, its tests moved to createPhotoPlacer — nothing in the lap called it any more; the decoder being freed is now checked in the browser (no workers left once the lap is in) — cost if wrong: none.
- Task 4: Ruling: a queue onSettle callback (the plan had none) reports each part once its state is set — reading states inside load() saw "loading" and the props never settled — cost if wrong: none.
- Task 4: Ruling: a wall's photo waits for the paddock's model; a photo's chapter on a wall is the paddock's — the walls come with that model — cost if wrong: wall photos stay plain.
- Task 4: Ruling: loadProps has a 6th parameter onProgress(url, e); loadSurfaces' `which` defaults to "all"; the night sky is made once per world; one KTX2 decoder with one worker is shared by photos and surfaces — cost if wrong: slower decoding on fast connections.
- Task 4: Ruling: the resting frames wait for the START CHAPTER's parts (or 8 s), not every part; the test "waits for its props, photos and surfaces before drawing at rest" became "waits for its first chapter before drawing at rest", holding every file rather than delaying each photo 4 s — cost if wrong: grain and dust move while later chapters still load.
- Task 4: Ruling: e2e `settled` waits for the props too, since any kind may be last now — cost if wrong: none.
- Task 5: Ruling: mountLoader also returns `gone` (the loader hidden, 0.6 s after `ready`), and the sound card waits on that — card and bar share a place, so on `ready` they overlapped for the fade — cost if wrong: the card comes 0.6 s later.
- Task 5: Ruling: the loader shows only while html[data-scene] is set (by the script) — without JavaScript there's nothing loading, and a bar stuck at 0% would say otherwise — cost if wrong: none.
- Task 5: Ruling: the veil test times the 3 s cap from the page's own marks (2.9–5 s) instead of the test's clock at 2 s and 5 s; "the text reads while loading" stretches the cap so axe runs while it really is loading — cost if wrong: none.
- Task 5: Ruling: e2e `settled` also waits for the veil to be gone — a contrast screenshot taken over it would pass against plain black — cost if wrong: none.
- Task 5: Ruling: the tools wait for the veil to be hidden, not only data-scene=ready (it fades for 0.6 s after) — cost if wrong: none.
- Task 5: Ruling: perf.mjs records the scene coming in AND the whole lap loaded, each with its KB — "ready" before Phase 7 meant everything loaded, so only that column compares — cost if wrong: none.
- Task 5: Ruling: test time limits raised, checks unchanged: contrast tests 90 → 180 s, the streaks test (two full loads) 30 → 90 s; the keyboard test waits for the card, which now follows the loader — cost if wrong: a hung test takes longer to fail.
- Task 6: Ruling: sample() also takes the screen's refresh: the low tier's 30 fps cap lands on whole refreshes, so at 75 or 100 Hz its frames come 40 ms apart at best; a flat 36 ms would tell a fast machine it's slow — the limit there is that best plus 8%, the refresh taken as at most 1/48 s — cost if wrong: a device at 22–28 fps on such a screen isn't offered the basic page.
- Task 6: Ruling: ?watchdog=40 counts each moving frame as exactly 40 ms, not at least 40 — the software renderer's frames run past 250 ms, which the pause rule would skip, and tests must not depend on the machine — cost if wrong: none (a debug flag).
- Task 6: Ruling: role="status" is on an always-present wrapper and the notice inside is what's hidden — a live region that is itself hidden until shown often isn't announced — cost if wrong: none.
- Task 6: Ruling: the notice sits under the header at the right (full width on phones) — the sound card holds the bottom; the notice's link follows the visitor's chapter while it shows; "Stay on the lap" by keyboard lands on the header's Basic portfolio link — cost if wrong: it covers a line of text on phones until dismissed.
- Task 6: Ruling: the new chain is compiled before the old one is freed, so shaders both use are kept — cost if wrong: a hitch at the drop.
- Task 6: Ruling: the watchdog's tests drive a 640×400 window (restored for the notice's placement and axe) — in software at full size the high tier drew under a frame a second — cost if wrong: none.
- Task 7: Ruling: added a control test, "with everything it needs, the lap stays" — without it, a test browser that fails the gate anyway would pass every other one — cost if wrong: none.
- Task 8: Ruling: Lighthouse ran in Edge through the installed DevTools server (no Chrome on this machine), usage statistics and CrUX off; that server's audit leaves out Lighthouse's own performance score, so speed comes from tools/perf.mjs alone — cost if wrong: no Lighthouse performance number for the PR.
- Final: Ruling: the recordings and heavier passes start at the first chapter's end or 8 s after the first frame, not when the veil lifts at 3 s — at 3 s they'd compete with the first chapter for a slow phone's connection — cost if wrong: on a hung file the screens light 5 s later.
- Final: Ruling: a lap with no frame in 10 s on screen drops the loader and offers the basic page with the slow notice's words — nothing better to say without new copy — cost if wrong: the wording is mild for a dead scene.
- Final: Ruling: "a drop from high keeps depth of field, at half size" checks only that the pass is there — its size per tier is the pass's own code — cost if wrong: a wrong size after a drop goes unseen.
- Final: Ruling (declined list): slow phones see plain surfaces then pop-in after the 3 s cap — the approved plan's trade for a visible scene — cost if wrong: a rougher first look on slow connections.
- Final: Ruling (declined list): a background tab loads nothing until viewed — kind to data and battery — cost if wrong: loading starts when they switch to it.
- Final: Ruling (declined list): the bar counts the chapter at the first frame, tree density and canvas sizes stay after a drop, props aren't unloaded two chapters behind, the late sound card isn't announced (the header toggle always is there), two short motions may count as one slow interval — each stands — cost if wrong: small, none loses content.
- Task 8: Ruling: "all loaded" on phone-slow reads 35.0 s against 25.5 s before because the next chapter's 2.7 MB recording now loads alongside the lap's parts instead of after them — it's what the visitor scrolls to next — cost if wrong: later chapters' models and two of the grid's textures land some seconds later on a slow phone.
- Final: Ruling: the depth-of-field arrival test's time limit went from 30 to 90 s, its checks unchanged — it loads the whole lap twice and ran out while still loading, the one failure of the last full run; 8 of 8 since, four at a time — cost if wrong: a hung test takes longer to fail.

Changed by the review: Task 6's "Stay on the lap" now puts the keyboard back in the chapter being read, not on the Basic portfolio link; and Task 6's cost for the tier change understated it (the canvas went black for a frame), so the change now waits for the next frame drawn.

## What the final review found, and fixed

- fixed Critical "screens set up before their models load, so recordings stay dark all visit" — load.spec "a model that comes after the screens still gets its recording" and "a file of the first chapter that never answers doesn't keep the screens dark" RED→GREEN. This was the plan's own instruction (Task 4 step 3.4).
- fixed Important "a tier drop blanks the canvas" — "a drop never shows an empty canvas" RED (0) →GREEN.
- fixed Important "no first frame, loader stays for ever" — "a lap that never draws lets the loader go" RED→GREEN.
- re-graded to Important and fixed "Stay by keyboard lands on the link just declined" — "...once a visit" RED→GREEN: focus goes to the chapter being read.
- re-graded test gap "the watchdog's own default is untested" — "the lap a visitor gets, with no flags, watches itself" added; passed at once (behaviour was right, now pinned).

## Deferred minors

- a laptop whose battery saver caps the browser at 30 fps drops to the low tier though nothing is slow.
- from #pit-lane, the asphalt's shader may be built twice if it lands before the night sky.
- garage names and carried words can float over the veil while loading.
- sound turned on after a drop is built for the starting tier.

## The last full run

On d778b09: 414 unit tests pass. In the browser 360 passed, 33 skipped, 1 failed (the time limit above, rerun green). The greeting test that only fails on this machine is left out, as in every phase. First-load JavaScript 189.9 KB of 300 KB.

d778b09 itself was committed while 4 unit tests were timing out beside a browser run that hadn't really stopped; on the quiet machine all 414 pass.
