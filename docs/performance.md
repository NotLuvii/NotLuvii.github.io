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
- **Scene ready:** the `lap:scene-ready` mark once the loader exists (Phase 7), before that when the props,
  photos and surfaces have all settled.
- **KB:** bytes transferred (compressed, as sent) up to scene ready.
- **While scrolling:** 6 s of steady scrolling at 0.6 screen heights a second, driven inside the page. Frames
  are the lap's drawn frames; p50 and p95 are the intervals between them.

What the profiles can't stand in for: a mid-range phone's GPU. A desktop CPU slowed 4× approximates a phone's
CPU, but the drawing here is done by a laptop RTX 4070. The phone profiles get the low tier, as a phone would,
and the low tier caps drawing at 30 fps, so their scroll rate shows the cap held, not the headroom a phone has.

## Before Phase 7

Build `a595f6c`, measured 2026-12-17.

| Profile | First contentful paint | First frame | Scene ready | KB to ready | Scrolling fps | p50 / p95 interval |
|---|---|---|---|---|---|---|
| phone-slow | 0.90 s | 2.79 s | 25.5 s | 4,161 | 28.3 | 34.7 / 35.2 ms |
| phone | 0.39 s | 1.66 s | 3.03 s | 4,161 | 28.4 | 34.7 / 35.0 ms |
| desktop-med | 0.11 s | 0.84 s | 1.79 s | 4,169 | 143.6 | 6.9 / 7.1 ms |
| desktop-high | 0.09 s | 0.79 s | 1.70 s | 4,169 | 143.3 | 6.9 / 7.1 ms |

A CPU profile of the phone-like first frame showed about 0.7 s building the world (sampling the curve and the
scenery's clearance search) and 0.8 s drawing the first frame, 0.53 s of it blocked on shaders compiled and
linked one at a time.
