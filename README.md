# notluvii.github.io

Luvneet Bamrah's portfolio, live at **https://notluvii.github.io**.

The site is a racing car, taken apart to show how it works, seen over one lap that the visitor drives by
scrolling. The car drops or drives from each chapter to the next, and stops at a close, lit set: the start lights, then
six projects, each with how it works and where it falls short. Three have a sector each (an F1 race simulator that
shows the odds behind the result, Lap Delta, which finds where one driver gains time on another, and a vehicle counter
that boxes and numbers what it counted), and three share the pit lane, each in a colour of its own (a scam detector, a
resume analyzer and a stock tracker). Then come the paddock, where the car comes apart beside my experience and each of my skills is pinned to the part that does
its job, and the finish, where five lights and one more scroll send it off. Real recordings of the projects play
on the screens beside the car, and the scam detector's own rules run on the page.

There are two pages, and each links to the other:

- **The lap** (`index.html`): the 3D scene behind a page of ordinary text.
- **The basic portfolio** (`basic.html`): the same work with no 3D. It reads completely without JavaScript.

## How the lap works

- **Text first.** `src/content.ts` holds every word on both pages, and a small Vite plugin
  (`vite.config.ts`) writes them into the HTML at build time. The 3D canvas sits behind the text, which never
  waits for it.
- **Scroll drives the camera.** Scrolling stays native. How far down the page the visitor is becomes a
  damped position on the lap (`src/lap/progress.ts`), and the camera follows keyframes round the car
  (`src/lap/path.ts`, `src/lap/keyframes.ts`). The speed readout is the car's, or the visitor's own
  scroll speed when that is faster.
- **One short thing at a time.** Each chapter is a few panels (`src/lap/chapters.ts`), and each shows only
  while its own shot does (`src/lap/panels.ts`). What is longer is one click away in a sheet, and all of it is
  always in the page's HTML.
- **Every project has a page of its own.** A press on a project's name, the car or its screen (`src/lap/pick.ts`), or its
  button, goes to `<project>.html`: what it is for, its recording full size, how it works step by step, what it found, how
  it was checked, what it can't do and what it is built with. The page is built like the lap (`src/lap/project/`): the same
  car, in that project's own light and place, with the camera walking round it as the page scrolls, and the next project at
  the end. Going back returns to the same place on the lap. The words are `details` and `found` in `src/content.ts`, each
  one from the project's own repository or its recording. With reduced motion, without WebGL or without JavaScript, the
  same page reads from top to bottom. `node tools/stills.mjs [base]` takes the pictures it opens on from a running build.
- **Projects, then experience.** The lap has two halves, and says which it is in: each one's name fills the screen as
  the car falls into it, then goes up beside the wordmark (`src/lap/acts.ts`), and the strip along the foot groups its
  bars the same way. Every project opens with its number, its name and what kind of thing it is.
- **The car floats.** From the drop to the finish there is no ground: the car hangs weightless in the dark, bobs,
  sways and rolls, and turns to the mouse (`src/lap/set/hover.ts`). Seen whole it has all its room; over a project's name it tips less, so as
  to stay off the words; close up it is almost still, so that a part stays under what is drawn on it
  (`tests/lap-clear.test.ts`). What is drawn on it goes with it. It stands on its wheels twice: on the grid, and at the
  finish, where it comes down, sinks on its suspension and launches.
- **The car stays, the camera swings.** Through the three sectors the car hangs where it came to a stop. Each opens on the
  whole of it over the project's name; one scroll on, the camera swings round it in under half a second, however fast
  the page is scrolled, to the part that does what the project does, close up (`src/lap/swings.ts`). The name
  travels along, word by word (`src/lap/glide.ts`). From one sector to the next the camera goes through the car, in at
  the cockpit and out by a front wheel, or in at a side pod and out of the exhaust. Inside it is black but for fine
  lines of air, which take the next one's colour on the way to the light at the end; that opens on the next sector
  (`src/lap/set/through.ts`), and the camera circles back round. The pit lane's projects swing the same way.
- **A part for each project, still on the car.** The camera never cuts: it is one shot round one car. What a project
  does is drawn in light on the part that stands for it (`src/lap/set/evidence.ts`): Lap Delta's two laps into turn 1
  over the front wheel, from real telemetry (`src/lap/set/braking.ts`); what the onboard camera sees, for the vehicle
  counter; a lamp on the front wing for each warning sign the scam detector found; the template a nose has to fit, for
  the resume; the air leaving the rear wing many ways, for the price guess. A line of words says why, with a line drawn
  to the part (`src/lap/pins.ts`).
- **Seven sets, one car, on black.** `src/lap/set/sets.ts` gives each chapter its hue, floor, lamps and what the
  car does; `src/lap/set/` builds them. Backgrounds are black, and a chapter's
  colour is only in its lights. The hues are the ones a race is read by: the start lights' red, caution's yellow, the pit
  wall's blue, go's green, the fastest lap's purple, all a little muted, with embers at the finish. The paddock is the
  exception, and all white (`src/lap/set/room.ts`).
- **Particles for each project.** Round the car hang thousands of points of light, in a shape that does what the project
  does: the same race run again and again for the race simulator, smoke that parts round the car for Lap Delta, night
  traffic for the vehicle counter, a wall of letters with warning marks in it for the scam detector, a pillar for each
  skill found or missing for the resume, and one line that fans out into many guesses for the price guess
  (`src/lap/set/places.ts`). Each is one draw. They fly into place as the camera comes. The start
  lights, the gates between chapters, the timing rows and the pole the vehicle counter's camera hangs on are particles too
  (`src/lap/set/dots.ts`). Nothing is modelled in code, and tests keep it so: what particles can't show waits for a real
  model.
- **Light along the bodywork.** The lines of light hold to the car's own lines, from the nose to the tail and off it, as
  smoke does in a wind tunnel, in bursts that run while nobody scrolls (`src/lap/set/flow.ts`). They are traced off the model by `npm run bodylines`. What is
  loose of them goes where the air does: back as the car drives, up as it falls, down after it as it lands
  (`src/lap/set/wake.ts`). How many there are is random, and dealt afresh in every section (`src/lap/set/deal.ts`). The car is lit
  as in a studio: thin strips that run its length, so that their reflections draw its shape.
- **One racing line.** One bold line runs through the whole lap, and the car is always on it: along the road at the
  grid, up above the car as it falls, through the air round it while it floats, and out under the lights at the finish
  (`src/lap/set/racing-line.ts`).
- **A leap, half way round.** On the way to the pit lane the camera runs on ahead and below, and the car leaps over it
  and settles in front of it (`LEAP` in `src/lap/look/passage.ts`).
- **Few words.** Beside the car each project has about fifteen words; all of what it does, and its limits, are a button away.
- **The car drops, or drives, between chapters.** Into the first sector the floor opens and the car falls, light streaming
  up past it, until it is caught in the air as by a trampoline: it goes on down past its place, comes back up over it,
  and bounces until it hangs there (`src/lap/set/bounce.ts`); into the paddock it falls again. A pointer going by pushes it, or in
  the paddock the loose part it passes, which floats back (`src/lap/set/nudge.ts`). Into the pit lane and out to the
  finish it drives, with streaks of light beside it, under a gate of light that names the next stop. At the finish the
  ground comes up to its wheels (`src/lap/set/landing.ts`), and where it stands its front wheels steer to the mouse. All of
  it follows the scroll, so it plays both ways, at any speed. The car stays at the middle of the world and the sets move
  past it (`src/lap/look/passage.ts`, `src/lap/set/world.ts`, `src/lap/set/stream.ts`).
- **One thing to look at.** While there are words to read, the camera is never quite still, in neutral light that
  shows the car's shape; the chapter's colour stays in the lights and the lines. The car and the words keep to
  their own sides of the frame
  (`src/lap/path.ts`, held to it by `tests/lap-clear.test.ts`).
- **Five lights, then go.** At the finish the car faces the lights and the camera locks. Each step of the scroll, about one notch of a
  wheel, lights a column of lamps; the sixth puts them out and the car launches in real time, out of the frame
  and into black (`src/lap/set/launch.ts`). With the picture gone, the words move to the middle of the screen
  (`src/lap/finale.ts`). Scrolling back undoes it all.
- **A startup screen.** A visit that begins at the grid opens on a race wheel's rev lights, which come on as the
  lap loads, over the name, and waits for the visitor to enter with or without sound. The wheel and the scroll keys
  point at the choice; tabbing into the page or using the scroll bar goes past it. A link into the lap goes
  straight there (`src/lap/intro.ts`).
- **The pointer.** With a mouse, a dot and a lagging ring stand in for the system's pointer once the lap is in,
  which grows over what can be pressed (`src/lap/cursor.ts`). It moves over water that can't be seen itself: its wake
  and a click's rings go out, cross and come to rest, and only bend the picture behind them (`src/lap/look/liquid.ts`,
  not on the two light tiers). Text boxes and dialogs keep the system's pointer.
- **Pages in 3D.** On a wide screen the words turn and lean in the room while the page is scrolled, and fly past the lens
  as the next ones come out of the depth; once the scroll stops they lie flat, to be read (`src/lap/pages.ts`). CSS does
  it in every browser. Where the
  browser has [HTML in canvas](https://github.com/WICG/html-in-canvas) (Chrome from 157, and Edge), the same pages are
  drawn into the 3D picture, where they curl and the water ripples over them, and they are still the page's own text, links
  and buttons (`src/lap/panes.ts`, `src/lap/look/leaves.ts`). On a phone the words lie flat, and come and go in depth.
- **Something in the air.** Each dark section has its own particles, near and far: embers, brake dust, wind, rain
  and hanging dust, and a few large ones right by the lens, out of focus (`src/lap/set/dust.ts`). The white paddock has none.
- **The golden ratio.** On a wide screen the words have 38.2% of the width and the car stands at the middle of
  the other 61.8%; on a tall one it is the same upwards (`src/lap/framing.ts`). Smaller type
  goes up by the ratio's square root.
- **Quiet type.** Headings have two sizes and one weight, and on a wide screen the words always stand at the foot of the
  left side; only the skills, all round the car, and the last words, in the middle, don't. A screen has one button at the
  most, and the rest are links (`src/lap/lap.css`).
- **The look.** The passes over the scene are tone mapping, bloom, grain, vignette, ambient occlusion,
  depth of field, chromatic aberration, a speed warp, the pointer's ripples, heat haze, smoke, streaks and lens dirt
  (`src/lap/look/`).
- **Smoke in the light.** Thin smoke hangs behind the car in every dark section, seen only where three beams of the
  section's colour fall through it; the rest stays black. It is a volume the car stands in, not a picture of one: it is
  found in a picture a quarter of the size, from the lens to whatever the depth says is there (`src/lap/look/smoke-pass.ts`).
  The pointer pushes it aside, and none lies over a recording.
- **Heat, light and air.** The air shimmers behind the exhausts and over glowing brakes, and bends only what is behind it,
  but never a recording; nor do lines or particles lie over one
  (`src/lap/look/haze.ts`). Soft shadow gathers where the car's parts meet, found from the picture's depth, on the medium
  and high tiers (`src/lap/look/ao.ts`); phones keep the shading baked into the car. Light seeps through the car's paint and
  its thin wings (`src/lap/set/car.ts`). The particles are thrown aside by the pointer, by a finger, and by the car as it
  launches, and drift back (`src/lap/set/scatter.ts`).
- **Loading by chapter.** Models and surfaces load two parts at a time, the visitor's chapter first
  and then ahead in lap order (`src/lap/loading/`). A bar counts the first chapter's real bytes, and the
  scene appears when they're in, or 3 s after the first frame at the latest.
- **Recordings that never hold a frame up.** A recording's frames are kept as the small files they came as; a worker fetches them and unpacks
  the two the reader is about to need (`src/lap/reel.ts`, `src/lap/set/unpack.worker.ts`).
- **Quality to suit the device.** Phones start at the low tier and desktops at the medium one
  (`src/lap/tier.ts`). If frames stay slow while the lap moves, it drops a tier at a time, and if even the
  lightest can't keep up it offers the basic portfolio, once a visit (`src/lap/watchdog.ts`). The step it came to is
  kept for the visit, so that the next page starts there. A big or dense screen is drawn at a size its tier can keep
  up with, fast screens at no more than 100 frames a second, and a page behind another window at 12
  (`src/lap/ambient.ts`).
- **Ways to the basic portfolio.** It's linked from every screen. Visitors are sent there, with their place
  kept, when they prefer reduced motion, when JavaScript is off, or when the browser can't draw the lap
  (`src/lap/gate.ts`).

Speed, and how it's measured: [docs/performance.md](docs/performance.md). The design and the decisions behind
each phase are in [docs/superpowers/](docs/superpowers).

### Debug flags

Add these to the lap's address, for example `/?chapter=pit-lane&perf`.

| Flag | What it does |
|---|---|
| `?chapter=<id>` | Starts at a chapter: `grid`, `f1-simulator`, `lap-delta`, `vehicle-counter`, `pit-lane`, `paddock` or `contact` |
| `?s=<n>` | Starts at camera keyframe `n` |
| `?q=min`, `low`, `lean`, `med` or `high` | Sets the quality tier, and leaves it there |
| `?clean` | Hides the words, the header and the strip, for a clear picture of the scene |
| `?perf` | Shows frames a second (the screen's refreshes, not the lap's drawn frames), and logs the start-up times |
| `?fx=tone,bloom` or `?fx=none` | Draws with only these passes (`tone`, `bloom`, `grain`, `vignette`, `ao`, `dof`, `ca`, `warp`, `liquid`, `haze`, `smoke`, `streaks`, `dirt`), or none |
| `?grade=none` | Leaves each chapter's finish (contrast, colour, bloom) neutral |
| `?still` | Stops time: no grain, particles or breathing between frames, and no wake behind the pointer |
| `?pages=css` | Leaves the words' pages to CSS where the browser could draw them into the picture |
| `?time=<seconds>` | Starts the clock at a later moment (with `?still`, it stays there) |
| `?watchdog` or `?watchdog=<ms>` | Watches for slow frames even with a tier set; with a number, takes every moving frame as that slow |
| `?force3d` | Skips the WebGL checks. Reduced motion still goes to the basic portfolio |
| `<project>.html?…` | The project pages take `q`, `fx`, `still`, `time`, `clean`, `pages` and `force3d` too |
| `?intro` | Shows the startup screen with the other flags on this page, most of which skip it |

## The lap's sound

The 3D lap is silent until the visitor chooses otherwise. The startup screen asks on every visit ("Enter with
sound" or "Enter without sound"), and a "Sound" toggle in the header changes it at any time. The choice is kept
on that device (`localStorage`, key `lap-sound`) for visits that skip the startup screen: one by a link into the
lap follows it, and asks only where there is none. No audio code downloads before sound is turned on (`src/lap/sound/sound.ts` is its own
chunk), and browsers only let it start from the visitor's own click, tap or key.

Every project is a page of its own, and the song goes on from one to the next: its place is kept in the tab as a page
goes, and the next one starts it there (`src/lap/sound/carry.ts`).

Everything heard is an MP3 in `src/lap/sound/files/`; nothing makes a sound in code as the page runs. The site's own
are the `site-*.mp3` there: a song (a slow pad and a soft pulse that go through a chord for each chapter); another for the
paddock and only there, weightless, with no beat (wide chords, a shimmer, a few glass notes in a very large room); a whoosh at
each sector line, the car's thud as it comes down at the finish, the scam detector's verdict, each project's screen, the finish,
its lights and the launch, and very quiet clicks for buttons and sheets. `npm run sounds:site` renders them, with the
room they ring in, from tones and noise.

Recordings put in that folder play in their place: a song, streamed and kept
muffled the whole lap (never opened past 1,400 Hz); if there is one, a second song (`music-paddock`) that takes
over in the paddock, a little more muffled (never past 800 Hz); a V10 whose loops follow the scroll speed, muffled as if through the garage wall (never past 1000 Hz); and recordings for
the launch, the landing and the garage. `npm run sounds` makes those files from the originals in
`Documents/Portfolio sounds`, and leaves out any without a line in that folder's `licences.txt`. Where there is no
recording the site's own sound plays; the V10's loops and the garage have none.

The song goes through a low-pass filter that each chapter sets (the vehicle counter's is the most muffled) and that
opens as the scroll speeds up. A hidden tab goes quiet; turning sound off pauses
the song and suspends the audio. A visitor who chose sound before hears it from their first
gesture the browser counts (the end of a tap, a click, any key but a modifier or Escape). If the browser
has no Web Audio, or anything in the sound fails, the toggle turns off and the lap carries on.
`node tools/sound-tour.mjs <baseURL> <outDir>` records the sound of one steady lap to `sound-tour.webm`.

## How the basic portfolio works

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

## Run it

```sh
npm ci
npm run dev        # http://localhost:5173
npm run build      # type-checks, then builds to dist/
npm run preview    # serves dist/ on http://localhost:4173
npm run budget     # the initial JavaScript, compressed, against its 300 KB budget (after a build)
```

## Tests

```sh
npm test           # unit tests (Vitest)
npm run test:e2e   # browser tests (Playwright) against the built site; run `npm run build` first
```

The unit tests hold the captions to the recordings: each manifest records what the app showed (the score, the
rules that matched, the skills, the running totals), and a caption that says anything else fails. They also
cover the lap's camera, sets, panels, loading order and sound as plain numbers, and that no panel is a wall of
text.

The browser tests drive both pages on a desktop and a phone: scrolling, the camera, every way to the basic
portfolio, loading with files that fail or never answer, a lost graphics context, text contrast against the
scene behind it, keyboard focus, sound that waits to be asked, and axe accessibility passes. They draw the
lap in software, so the full run takes about 20 minutes on a fast computer.

Set `PW_CHROMIUM_PATH` to use an installed Chromium instead of Playwright's. Set `SCAM_TOOL_DETECTORS` to the
tool's `js/detectors.js` to check the vendored rules against it.

## Deploying

`.github/workflows/site.yml` runs both test suites on every pull request and every push to `main`, the browser
tests spread over twenty machines. A push to `main` that passes them all is published to GitHub Pages; one that fails leaves
the live site as it was.

## Making the assets

The built files are in the repo, so none of this is needed to run the site.

| Command | Makes | Needs |
|---|---|---|
| `npm run art` | The race car and the vehicle counter's camera in `public/models/`, from the downloaded originals (`tools/art.mjs` says where to put them) | Blender |
| `npm run textures` | The asphalt in `public/textures/`, from Poly Haven | KTX-Software (`ktx`) |
| `npm run brand -- <address>` | The icons and the share image, from a running build | Edge |

### The recordings

Every recording is the project itself in use, driven by a script, with nothing on screen drawn for it. Each comes
from the project's `portfolio-2026` branch (Lap Delta has only one), running locally.

```sh
# F1 Driver Performance Indicator (its built site is in that repo's docs/ folder) and Lap Delta (`npm run build`)
node tools/record-apps.mjs f1 ../F1-Driver-Performance-Indicator/docs
node tools/record-apps.mjs delta ../Lap-Delta/dist

# The pit lane's three, all running: the scam detector (Fraud-Detection-Tool, `npm start`), Resume Analyzer
# (Resume-Analyze, `python app.py`) and StockPredict (StockPredictor, `PORT=4303 python StockPredict/app.py`)
node tools/record-apps.mjs pit path/to/resume.pdf

# Vehicle counter: `python app.py --input clip.webm` in Traffic-Detection counts the clip and writes the report
node tools/record-apps.mjs traffic ../Traffic-Detection/report
```

## Credits

| Folder | What it is | Whose | Licence |
|---|---|---|---|
| `public/sequences/pit/` | Recordings of the scam detector, the resume analyzer and StockPredict at work; StockPredict's prices came from Yahoo Finance through yfinance | Luvneet Bamrah's own projects | Luvneet's own |
| `public/sequences/traffic/` | A recording of the vehicle counter's report on a third-party clip (below) | Thomas1313's video, with Luvneet Bamrah's own project around it | CC BY-SA 4.0 |
| `public/sequences/f1/` | A recording of the F1 race simulator: the odds, a race and the view on board | Luvneet Bamrah's own project | Luvneet's own |
| `public/sequences/delta/` | A recording of Lap Delta comparing two qualifying laps; the telemetry is from [OpenF1](https://openf1.org), the corner numbers from MultiViewer | Luvneet Bamrah's own project, showing OpenF1's data | CC BY-NC-SA 4.0, as OpenF1's data is |
| `src/lap/set/braking.ts` | Two drivers' speeds and times into one corner, resampled for the lines over the front wheel; the telemetry is from [OpenF1](https://openf1.org) | OpenF1's data | CC BY-NC-SA 4.0 |
| `src/lap/set/bodylines.ts` | Points along the race car's bodywork, traced off its model by `npm run bodylines`, for the light that runs along it | "2004 Ferrari F2004" by Dave Love SketchFab (below) | CC BY 4.0 |
| `public/models/`: `car.glb`, `car-light.glb` and `car-shadow.webp` | The race car: every texture, sponsor and maker's mark removed, repainted, cut into parts that come apart, and compressed by `art/car.py` | "2004 Ferrari F2004" by Dave Love SketchFab (below) | CC BY 4.0 |
| `public/models/`: `camera.glb` | The vehicle counter's camera, "Security Camera 01", trimmed and compressed by `art/camera.py` | Alexander Otterbeck and Yann Kervran, [Poly Haven](https://polyhaven.com/a/security_camera_01) | CC0 |
| `public/textures/` | The asphalt's grain (`asphalt_track`: normal and roughness), resized and compressed by `npm run textures` | Dimitrios Savva, [Poly Haven](https://polyhaven.com/a/asphalt_track) | CC0 |
| `assets/archivo-*` in the build | The typeface, [Archivo](https://github.com/Omnibus-Type/Archivo), bundled from Fontsource | Archivo by Omnibus-Type | OFL-1.1 |
| `public/favicon.*`, `public/apple-touch-icon.png`, `public/og.jpg` | The icon and the image link previews show: a racing line, and a frame of the lap (`npm run brand`) | Made for this site; the frame, like the screenshots in `docs/screenshots/`, shows the race car above | Luvneet's own; the car CC BY 4.0 |
| `public/projects/` | The picture each project's page opens on, and the one its link previews show (`node tools/stills.mjs`) | Made for this site; each shows the race car above | Luvneet's own; the car CC BY 4.0 |
| `src/lap/sound/files/`: `site-music.mp3`, `site-music-paddock.mp3`, `site-sector.mp3`, `site-verdict.mp3`, `site-screen.mp3`, `site-finish.mp3`, `site-light.mp3`, `site-launch.mp3`, `site-landing.mp3`, `site-click.mp3`, `site-open.mp3`, `site-close.mp3` | The music, the lap's moments and the interface's clicks, rendered from tones and noise by `npm run sounds:site`; no recording is in them | Made for this site | Luvneet's own |
| `assets/basis_transcoder-*` in the build | The Basis Universal transcoder that decodes the KTX2 surfaces, bundled from three.js by the build | Binomial LLC | Apache-2.0 |

Libraries: [three.js](https://threejs.org) (MIT) and [GSAP](https://gsap.com) (GSAP's standard
"no charge" licence) on the site, and meshoptimizer's decoder (MIT) by Arseny Kapoulkine,
which visitors download with the models; glTF Transform and the meshoptimizer encoder (MIT) at build time only.
The lap's sound, downloaded only by a visitor who turns it on: [audiorective](https://www.npmjs.com/package/@audiorective/core)
(`@audiorective/core`, MIT) with its dependencies alien-signals (MIT) and immer (MIT). The tools that make the MP3s
(`npm run sounds:site` and `npm run sounds`) encode them with [lamejs](https://www.npmjs.com/package/@breezystack/lamejs) (LGPL-3.0), at build time only.

The race car: this work is based on
["2004 Ferrari F2004"](https://sketchfab.com/3d-models/2004-ferrari-f2004-827e64acecba4f008759ae30a5bfeecc) by
[Dave Love SketchFab](https://sketchfab.com/Tyler_Dave), licensed under
[CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). The licence covers the model, not the marks on the
real car, so none of them are used, and this site has no connection with Ferrari or Formula 1.

The vehicle counter chapter uses
[“Intersection Pie-IX-Sherbrooke”](https://commons.wikimedia.org/wiki/File:Intersection_Pie-IX-Sherbrooke.webm)
by Thomas1313, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), via Wikimedia
Commons. The recording of it in `public/sequences/traffic/` is shared under the same licence.

The lap's techniques (a scroll-driven camera, a look per chapter, a sound choice on entry) were studied from
[ysuriadesign.co](https://ysuriadesign.co/); none of its assets, text, models or sounds are used here. The notes
are in [docs/reference-notes.md](docs/reference-notes.md).
