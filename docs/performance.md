# Performance

The lap's budgets (spec §9): first frame under 3 s on a mid-range phone, 60 fps on desktop, at least 30 fps
on a mid-range Android phone at the low tier, and initial JavaScript under 300 KB compressed
(`npm run budget`).

## How it's measured

`node tools/perf.mjs <baseURL> <out.json>` drives Edge (`--channel chrome` for Chrome) against a local build
(`npm run build`, then `npx vite preview`). It renders on the real GPU: an RTX 4070 laptop GPU through ANGLE
on Direct3D 11. Each profile runs in a fresh context with the cache disabled, at `/?perf`, with no
`force3d`, so the real gate and tier choice run.

| Profile | Device | CPU | Network |
|---|---|---|---|
| phone-slow | Pixel 7 viewport and touch | slowed 4× | 150 ms latency, 1.6 Mbps down, 750 Kbps up (Lighthouse's mobile throttling) |
| phone | Pixel 7 viewport and touch | slowed 4× | not throttled |
| desktop-med | 1440×900 | not slowed | not throttled |
| desktop-high | 1440×900, `?q=high` | not slowed | not throttled |

- **First contentful paint:** the browser's paint timing (the page's text).
- **First frame:** the `lap:first-frame` mark, when the 3D view first draws.
- **Scene in:** the `lap:scene-ready` mark, when the veil lifts: the visitor's first chapter has arrived, or
  3 s have passed since the first frame. Until then the text reads over a dark page with a loading bar. (Before
  Phase 7 there was no veil: the first frame was the scene, in grey boxes.)
- **All loaded:** when the models and surfaces have all settled.
- **KB:** bytes transferred (compressed, as sent) up to each of those moments.
- **While scrolling:** 6 s of steady scrolling at 0.6 screen heights a second, driven inside the page. Frames
  are the lap's drawn frames; p50 and p95 are the intervals between them.

What the profiles can't stand in for: a mid-range phone's GPU. A desktop CPU slowed 4× approximates a phone's
CPU, but the drawing here is done by a laptop RTX 4070. The phone profiles get the low tier, as a phone would,
and the low tier caps drawing at 30 fps, so their scroll rate shows the cap held, not the headroom a phone has.

## Particles, haze and occlusion

Measured 2026-12-25, once the car stayed through the projects and the particles, the heat haze, the ambient occlusion and
the seeping light were in. This time the browser drew on the laptop's integrated GPU (an AMD Radeon 780M), on a 165 Hz
screen, so the rows below aren't directly comparable with the older ones.

| Profile | First contentful paint | First frame | Scene in | KB to scene in | All loaded | KB to all loaded | Scrolling fps | p50 / p95 interval |
|---|---|---|---|---|---|---|---|---|
| phone-slow | 1.14 s | 3.04 s | 6.06 s | 661 | 14.3 s | 2,078 | 26.0 | 36.4 / 42.5 ms |
| phone | 0.56 s | 1.56 s | 2.27 s | 2,067 | 2.45 s | 2,077 | 26.9 | 36.4 / 42.5 ms |
| desktop-med | 0.13 s | 0.40 s | 0.58 s | 2,369 | 0.66 s | 2,380 | 162.3 | 6.1 / 6.2 ms |
| desktop-high | 0.13 s | 0.31 s | 0.50 s | 2,369 | 0.58 s | 2,380 | 158.9 | 6.1 / 6.3 ms |

The version before it, measured in turn with this one on the same machine, twice each on phone-slow: first frame 2.97
and 2.98 s, against 3.08 and 3.09 s; scrolling 26.8 and 26.9 fps, against 26.3 and 26.0. So on that slow connection the
first frame is now about 0.1 s later, a little over the 3 s budget: there are some 30 KB more to download. The phone's
scroll rate is the low tier's cap of 30 fps, which a 165 Hz screen can only hold at every sixth refresh (27.5 fps); a
60 Hz phone's falls on every second one. A real mid-range phone has still to be measured.

## The drive

Measured 2026-12-23, the same way on the same machine, once the car drove from chapter to chapter and the new
projects' recordings were in. A set the fog hides isn't drawn, so two sets, the gantry and the streaks of light
stay within the same draw budget (110 calls at low, 120 at medium: `e2e/lap.spec.ts`).

| Profile | First contentful paint | First frame | Scene in | KB to scene in | All loaded | KB to all loaded | Scrolling fps | p50 / p95 interval |
|---|---|---|---|---|---|---|---|---|
| phone-slow | 1.08 s | 2.93 s | 5.94 s | 631 | 13.9 s | 2,223 | 28.3 | 34.7 / 41.7 ms |
| phone | 0.48 s | 1.47 s | 2.02 s | 2,038 | 2.07 s | 2,042 | 27.4 | 34.7 / 55.5 ms |
| desktop-med | 0.10 s | 0.27 s | 0.41 s | 2,339 | 0.45 s | 2,347 | 143.6 | 6.9 / 7.1 ms |
| desktop-high | 0.10 s | 0.27 s | 0.38 s | 2,115 | 0.50 s | 2,729 | 143.8 | 6.9 / 7.1 ms |

## One car, one shot

Measured 2026-12-22, the same way on the same machine, once the car's parts led each chapter and the finish
launched it. Nothing new is downloaded but words and code (190.5 KB of initial JavaScript, from 188).

| Profile | First contentful paint | First frame | Scene in | KB to scene in | All loaded | KB to all loaded | Scrolling fps | p50 / p95 interval |
|---|---|---|---|---|---|---|---|---|
| phone-slow | 1.01 s | 2.76 s | 5.77 s | 629 | 13.5 s | 2,212 | 28.2 | 34.7 / 48.6 ms |
| phone | 0.46 s | 1.34 s | 1.83 s | 2,036 | 1.88 s | 2,041 | 27.5 | 34.7 / 55.5 ms |
| desktop-med | 0.10 s | 0.32 s | 0.45 s | 2,337 | 0.47 s | 2,344 | 143.6 | 6.9 / 7.1 ms |
| desktop-high | 0.10 s | 0.29 s | 0.43 s | 2,337 | 0.45 s | 2,344 | 143.6 | 6.9 / 7.1 ms |

## The redesign

Measured 2026-12-22, the same way on the same machine, on the lap rebuilt round a racing car in seven lit sets.

| Profile | First contentful paint | First frame | Scene in | KB to scene in | All loaded | KB to all loaded | Scrolling fps | p50 / p95 interval |
|---|---|---|---|---|---|---|---|---|
| phone-slow | 1.02 s | 2.76 s | 5.77 s | 626 | 13.7 s | 2,336 | 28.3 | 34.7 / 48.6 ms |
| phone | 0.44 s | 1.27 s | 1.74 s | 2,033 | 1.79 s | 2,038 | 27.6 | 34.8 / 48.6 ms |
| desktop-med | 0.10 s | 0.30 s | 0.44 s | 2,334 | 0.46 s | 2,341 | 143.6 | 6.9 / 7.1 ms |
| desktop-high | 0.11 s | 0.27 s | 0.41 s | 2,334 | 0.43 s | 2,341 | 143.3 | 6.9 / 7.1 ms |

No frame of the lap compiles a shader once everything is in, and the other sets' reflections are made one at a
time while the lap rests and the page is idle: 14–16 ms each at the phone's size on a Radeon 780M. The floor's mirror draws the scene a second time:
with it, a frame is 72–102 draw calls on the low tier and 84–114 on the medium one.

The GPU's own time a frame, by chapter, at 1440×900 (med) and a Pixel 7's size (low, min):

| GPU | Desktop, med | Phone, low | Phone, min |
|---|---|---|---|
| RTX 4070 laptop | 1.0–1.7 ms at every tier | | |
| Radeon 780M (built into the processor) | 5.4–6.7 ms | 3.1–4.3 ms | 1.4–1.7 ms |

60 fps allows 16.7 ms and 30 fps allows 33.3 ms.

Lighthouse, on both `/` and `/basic.html`, mobile and desktop: accessibility, best practices and SEO all 100.
The tool used leaves out Lighthouse's own performance score.

### Against the budgets

| Budget | Result |
|---|---|
| Initial JavaScript under 300 KB compressed | Met: 187.9 KB |
| First frame under 3 s on a mid-range phone | Met by the first frame (2.76 s on phone-slow), drawn behind the loader. The scene is uncovered at 5.8 s; the text reads from 1.0 s |
| 60 fps on desktop | Met: 144 fps, this screen's refresh |
| At least 30 fps on a mid-range Android phone, low tier | Not measured on a phone. The simulated phones drew 27.6–28.3 fps (the cap falls on every fifth refresh of a 144 Hz screen: 34.7 ms). On Luvneet's own phone, over home Wi-Fi on 2026-12-22, they reported the redesign ran smoothly; no model or frame figures were taken |
| Lighthouse accessibility at least 95 | Met: 100 |

## Before Phase 7 (the first design)

Build `a595f6c`, measured 2026-12-17.

| Profile | First contentful paint | First frame | All loaded | KB to all loaded | Scrolling fps | p50 / p95 interval |
|---|---|---|---|---|---|---|
| phone-slow | 0.90 s | 2.79 s | 25.5 s | 4,161 | 28.3 | 34.7 / 35.2 ms |
| phone | 0.39 s | 1.66 s | 3.03 s | 4,161 | 28.4 | 34.7 / 35.0 ms |
| desktop-med | 0.11 s | 0.84 s | 1.79 s | 4,169 | 143.6 | 6.9 / 7.1 ms |
| desktop-high | 0.09 s | 0.79 s | 1.70 s | 4,169 | 143.3 | 6.9 / 7.1 ms |

A CPU profile of the phone-like first frame showed about 0.7 s building the world (sampling the curve and the
scenery's clearance search) and 0.8 s drawing the first frame, 0.53 s of it blocked on shaders compiled and
linked one at a time.

## After Phase 7 (the first design)

Build `d778b09`, measured 2026-12-22, the same way on the same machine.

| Profile | First contentful paint | First frame | Scene in | KB to scene in | All loaded | KB to all loaded | Scrolling fps | p50 / p95 interval |
|---|---|---|---|---|---|---|---|---|
| phone-slow | 0.95 s | 2.47 s | 5.50 s | 372 | 35.0 s | 6,366 | 28.8 | 34.7 / 34.9 ms |
| phone | 0.43 s | 1.46 s | 1.99 s | 2,421 | 2.72 s | 6,553 | 28.4 | 34.7 / 41.6 ms |
| desktop-med | 0.10 s | 0.35 s | 0.56 s | 2,505 | 0.78 s | 5,400 | 144.0 | 6.9 / 7.1 ms |
| desktop-high | 0.10 s | 0.34 s | 0.56 s | 2,421 | 0.72 s | 5,199 | 144.0 | 6.9 / 7.1 ms |

"All loaded" isn't like for like with the table above. The next chapter's recording (about 2.7 MB) used to
start only once everything else was in, so it wasn't counted; now it starts after the first chapter, or 8 s
after the first frame, and shares the connection. Without it the lap's parts are about the same 3.6 MB.

Lighthouse, on both `/` and `/basic.html`, mobile and desktop (build `c8bbdbb`): accessibility 100, best
practices 96, SEO 100. The one audit that fails is a missing `/favicon.ico`. The tool used leaves out
Lighthouse's own performance score.

### Against the budgets then

| Budget | Result |
|---|---|
| Initial JavaScript under 300 KB compressed | Met: 189.9 KB |
| First frame under 3 s on a mid-range phone | Met by the first frame (2.47 s on phone-slow). On that connection the scene itself is only uncovered at 5.5 s, and some of its surfaces still arrive after that; the text reads from 0.95 s |
| 60 fps on desktop | Met: 144 fps, this screen's refresh |
| At least 30 fps on a mid-range Android phone, low tier | Not measured on a phone: the low tier's cap gave 28.4–28.8 fps here (every fifth refresh of a 144 Hz screen is 34.7 ms; a 60 Hz phone's cap falls on 33.3 ms). On Luvneet's own phone, over home Wi-Fi on 2026-12-22, they reported the lap ran smoothly; no model or frame figures were taken |
| Lighthouse accessibility at least 95 | Met: 100 |
