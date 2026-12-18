# notluvii.github.io

Luvneet Bamrah's portfolio, live at **https://notluvii.github.io**.

It tells one story by scroll: three tools I built that explain each answer they give. A scam
detector that names every warning sign behind its score, a resume analyzer that shows which of a
posting's skills are missing, and a vehicle counter that boxes and numbers what it counted. Each
chapter is a real recording of the app, scrubbed as you scroll. A thread in one signal colour
carries the evidence from one tool to the next, and the scam detector's own rules run on the page.

## How it works

- **One page, written at build time.** `src/content.ts` holds every word on the page and
  `src/render.ts` turns it into HTML in a small Vite plugin (`vite.config.ts`). The page reads
  completely without JavaScript.
- **Scroll-scrubbed recordings.** Each chapter's stage is `position: sticky` inside a tall track.
  GSAP ScrollTrigger only reads how far through the track the visitor is, and `src/sequence.ts`
  draws the matching frame of a WebP image sequence on a canvas. Scrolling stays native: no
  hijacking, no snapping; the stories move only as the visitor scrolls.
- **Light first screen.** Frames load only as their chapter approaches, sparse frames first
  (the first, the last, then every 16th, 8th and so on), and phones get recordings made at phone size.
- **Reduced motion and no JavaScript.** With `prefers-reduced-motion: reduce` or without
  JavaScript, every moment is a still with its caption, and nothing is sticky.
- **The greeting.** "Hi, I am Luvneet." The name scrambles into random characters and settles into
  each phrase in turn (`src/greeting.ts`). Every phrase sits hidden in the same grid cell, so the
  headline keeps the height of the longest and nothing below it moves. Screen readers get one fixed label.
- **The field of dots.** Behind every section, dots drift slowly and draw faint lines to their near
  neighbours, and, with a mouse, to the pointer (`src/field.ts`). They stay put as the page scrolls. The pause button in the bar stops the
  dots and the greeting, and the choice is remembered on that device. With reduced motion the dots are
  drawn still and the greeting stays on the name.
- **Scroll animations** (`src/reveal.ts`), each tied to the scroll position so scrolling back
  reverses it: headings rise into place word by word, the greeting recedes as the work begins,
  chapter intros and About light up word by word as you read down, the experience line draws down as
  each role arrives and its figures count up, and cards slide up into place. Without motion (or
  without JavaScript) everything is simply in place.
- **Large screens.** From 2048px wide the root size grows, to 125% at 2560, so a large monitor gets
  a larger page rather than a laptop's page in a sea of black.
- **The checker.** `public/vendor/detectors.js` is a verbatim copy of the scam detector's rules,
  so the "try it" box scores text exactly as the tool does.

## The lap's sound

The 3D lap is silent until the visitor chooses otherwise. A card at the grid asks once ("Start with
sound" or "Start muted"), and a "Sound" toggle in the header changes it at any time. The choice is kept
on that device (`localStorage`, key `lap-sound`); a visitor who scrolls on without choosing is asked
again next visit. No audio code downloads before sound is turned on (`src/lap/sound/sound.ts` is its own
chunk), and browsers only let it start from the visitor's own click, tap or key.

Everything is synthesized in the browser with audiorective (`src/lap/sound/`): a slow pad and a soft
pulse in each chapter's own chord, through a low-pass filter that each chapter sets (the vehicle
counter's drizzle is the most muffled) and that opens as the scroll speeds up; the start lights, a whoosh
at each sector line, the scam detector's verdict, the garage doors and the finish; and very quiet clicks
for buttons and sheets, all through a generated room. A hidden tab goes quiet; turning sound off stops
the pulse's clock and suspends the audio. A visitor who chose sound before hears it from their first
gesture the browser counts (the end of a tap, a click, any key but a modifier or Escape). If the browser
has no Web Audio, or anything in the sound fails, the toggle turns off and the lap carries on.
`node tools/sound-tour.mjs <baseURL> <outDir>` records the sound of one steady lap to `sound-tour.webm`.

## Run it

```sh
npm ci
npm run dev        # http://localhost:5173
npm run build      # type-checks, then builds to dist/
npm run preview    # serves dist/ on http://localhost:4173
```

## Tests

```sh
npm test           # unit tests (Vitest)
npm run test:e2e   # browser tests (Playwright) against the built site; run `npm run build` first
```

The unit tests hold the captions to the recordings: each manifest records what the app showed
(the score, the rules that matched, the skills, the running totals), and a caption that says
anything else fails. The browser tests cover the scrub, lazy loading, phone and desktop
recordings, sideways overflow from 320 to 1440 pixels, keyboard focus, reduced motion, no
JavaScript, the old site's addresses and an axe accessibility pass.

Set `PW_CHROMIUM_PATH` to use an installed Chromium instead of Playwright's. Set
`SCAM_TOOL_DETECTORS` to the tool's `js/detectors.js` to check the vendored rules against it.

## Deploying

`.github/workflows/site.yml` runs both test suites on every push and pull request. A push to
`main` that passes them is published to GitHub Pages; one that fails leaves the live site as it
was.

## Making the footage

The recordings come from each app's `redesign-2026` branch, running locally.

```sh
# Scam detector (Fraud-Detection-Tool, `npm start`) and Resume Analyzer (Resume-Analyze, `python app.py`)
node tools/record-web.mjs scam <rawDir>
node tools/record-web.mjs resume <rawDir> --resume path/to/resume.pdf
python tools/encode_sequence.py <scam|resume> <rawDir> public/sequences/<scam|resume>

# Vehicle counter (Traffic-Detection): `python app.py --input clip.webm` writes tracks.json; then, in that repo,
python render.py clip.webm tracks.json annotated.mp4 --frames-dir <framesDir> --every 3 --width 1600 --max-frames 360
python tools/encode_traffic.py <framesDir> <tracks.json> public/sequences/traffic --every 3 --count 120
```

## Credits

| Folder | What it is | Whose | Licence |
|---|---|---|---|
| `public/sequences/scam/`, `public/sequences/resume/` | Recordings of the scam detector and the resume analyzer at work | Luvneet Bamrah's own tools | Luvneet's own |
| `public/sequences/traffic/` | The vehicle counter's annotated frames of a third-party clip (below) | Thomas1313, annotated by the vehicle counter | CC BY-SA 4.0 |
| `public/models/` | The lap's 3D props, built by `art/props.py` (`npm run art`) | Made for this site | Luvneet's own |
| `public/photos/` | Car photographs on the lap's hoardings and walls, cropped and compressed by `npm run photos`, with a number plate and two dealer plates blurred | Luvneet Bamrah, from LN Photos | Luvneet's own |
| `public/textures/` | Photo-scanned surfaces (`asphalt_track`, `asphalt_pit_lane`, `brushed_concrete`, `forest_ground_04`: colour, normal and roughness) and a night sky for reflections (`moonless_golf`), resized and compressed by `npm run textures` | [Poly Haven](https://polyhaven.com): asphalt by Dimitrios Savva, concrete by Dimitrios Savva and Dario Barresi, ground by Rob Tuytel and Rico Cilliers, sky by Greg Zaal | CC0 |
| `assets/basis_transcoder-*` in the build | The Basis Universal transcoder that decodes the KTX2 photos, bundled from three.js by the build | Binomial LLC | Apache-2.0 |

Libraries: [three.js](https://threejs.org) (MIT) and [GSAP](https://gsap.com) (GSAP's standard
"no charge" licence) on the site, and meshoptimizer's decoder (MIT) by Arseny Kapoulkine,
which visitors download with the props; glTF Transform and the meshoptimizer encoder (MIT) at build time only.
The lap's sound, downloaded only by a visitor who turns it on: [audiorective](https://www.npmjs.com/package/@audiorective/core)
(`@audiorective/core` and `@audiorective/clock`, MIT) with its dependencies alien-signals (MIT) and immer (MIT). Every sound
is synthesized in the browser, so there are no audio files to license.

The vehicle counter chapter uses
[“Intersection Pie-IX-Sherbrooke”](https://commons.wikimedia.org/wiki/File:Intersection_Pie-IX-Sherbrooke.webm)
by Thomas1313, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), via Wikimedia
Commons. The annotated frames in `public/sequences/traffic/` are shared under the same licence.
