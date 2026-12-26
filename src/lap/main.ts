import { breath, frameCost, frameGate, REST_WAIT_MS, restReady } from "./ambient";
import { chapterAt, chapterFromScroll, scrollFromT, tFromBounds, type Bounds } from "./chapters";
import { bindDialogs } from "./dialog";
import { lift, pinState, updatePins } from "./pins";
import { hashId, parseFlags, startId, type Flags } from "./flags";
import { createFinale } from "./finale";
import { mountIntro } from "./intro";
import { fxFor, type FxName } from "./look/fx";
import { gradeFor } from "./look/grade";
import type { Row } from "./set/tower";
import { alone, kmh, type Passage, passageAt } from "./look/passage";
import { createFollower, createLiquid } from "./look/liquid";
import { createWarp, isCut } from "./look/warp";
import { createActs } from "./acts";
import { updateHud } from "./hud";
import { createPages } from "./pages";
import { createPanels } from "./panels";
import type { createPanes } from "./panes";
import { mountCursor, stateOver } from "./cursor";
import { PADDOCK_SONG, SONG } from "./sound/song";
import { mountSound, type SoundDebug } from "./sound/switch";
import type { Pose, Vec3 } from "./keyframes";
import { KEYFRAMES, LINES, PATH } from "./path";
import { Color } from "three";
import { Progress, Spring2 } from "./progress";
import { createStage, type Stage } from "./stage";
import { isLight, chooseTier, type Tier } from "./tier";
import { createWatchdog } from "./watchdog";
import { mountLoader } from "./loading/loader";
import { lapParts, readSizes } from "./loading/parts";
import { createQueue, type PartState, type Queue } from "./loading/queue";
import { type Launch, launchedFor } from "./set/launch";
import { Swing } from "./set/hover";
import { createScatter } from "./set/scatter";
import { createSwings } from "./swings";
import { buildWorld } from "./set/world";
import type { ScreenState, Screens } from "./set/screens";
import type { ToolStop } from "./screens";

/* The lap: a fixed WebGL canvas behind a tall native scroll track of real text. Scroll position becomes
   a damped 0–1 progress, and the camera samples a keyframed path with it. The text never waits on any
   of this: the checker and the panels work before the first frame, and without one. */

type LapDebug = {
  t: number;
  target: number;
  velocity: number;
  chapter: number;
  /** Long jumps cut inside the warp so far (a map link, "Another lap", Home or End across two or more
      chapter lines). */
  cuts: number;
  /** Each keyframe's lap progress, for ?s and tests. */
  keys: number[];
  /** Frames drawn so far: every frame while something moves, fewer at rest (none with ?still, or in a
      hidden tab). */
  frames: number;
  /** The ambient clock, in seconds: what moves at rest moves with it. It stands still with ?still. */
  time: number;
  /** The models: the car and the vehicle counter's camera. Loading, then all loaded or some missing. */
  props: "loading" | "loaded" | "partial";
  /** The asphalt's grain, the same way: without it the floor stays smooth. */
  surfaces: "loading" | "loaded" | "partial";
  /** Each part the lap loads after its first frame and how it stands: the visitor's chapter loads first,
      then ahead in lap order. */
  parts(): Record<string, PartState>;
  /** The set on show: its stop, whether the car stands on it, and how far the car is open (0–1). */
  set(): ReturnType<ReturnType<typeof buildWorld>["state"]>;
  /** Shaders compiled while drawing the very first frame (−1 until it is drawn): none, when they were all
      compiled before it. */
  firstCompiles: number;
  /** Shaders compiled inside a later frame, which stalls it, by name (only with ?force3d): none, either. */
  lateCompiles: string[];
  /** The last frame's draw calls and triangles (every pass counted), and the geometries and textures on the GPU. */
  info(): { calls: number; triangles: number; geometries: number; textures: number };
  /** The camera's swings in the sectors (swings.ts): which stretch between two of their lines it is in, and whether
      it is on its way round. */
  swing(): { zone: number; busy: boolean };
  /** The look: the passes running, whether the pointer has scattered the particles and has liquid behind it, the drive between chapters (how fast, and how far the colour has turned
      from one to the next), and the warp's strength. */
  look(): { passes: FxName[]; warp: number; scattered: boolean; liquid: boolean } & Passage;
  /** The recordings on the screens (null until their chunk loads, after the start chapter's parts): each one's frame
      drawn, frames in, frames in all, draws so far, and for the vehicle counter the totals it shows. */
  screens(): Record<ToolStop, ScreenState> | null;
  /** The labels with a line to the car, in the panels on show: each one's part, and where its line ends on
      screen (CSS pixels). None on phones, where they stand in the words. */
  pins(): { name: string; x: number; y: number }[];
  /** The timing tower's rows, top down, and how many are lit (null until they're painted). */
  tower(): { rows: Row[]; lit: number } | null;
  jump(key: string | number): void;
  /** Goes straight to a lap progress, with the camera already there. */
  to(t: number): void;
  redraw(): void;
  /** The finish: its lamps lit, how far the car has gone, and how black the picture is. */
  launch(): Launch;
  /** The sound: off until the visitor chooses it. */
  sound: SoundDebug;
  /** The quality tier the lap draws at now: the one it started at, or lower once the watchdog has stepped in. */
  tier: Tier;
  /** Whether the scene is still behind its veil, or in: once the first chapter is, or 3 s after the first frame. */
  scene: "loading" | "ready";
};
declare global {
  interface Window {
    __lap?: LapDebug;
  }
}


performance.mark("lap:start");
bindDialogs(document.getElementById("track")!);
// The checker's code, the first time its sheet opens: the lap's first frame doesn't wait on it.
document.getElementById("try")?.addEventListener("sheet:open", () => void import("../mount-checker").then((m) => m.mountCheckerWhenReady()), { once: true });
// A ring for mice, trackpads and pens.
mountCursor();
boot();

/** The startup screen's own black (lap.css, .intro-sheet), in light: the picture is that while it is up. */
const INTRO: readonly [...Vec3, number] = (({ r, g, b }) => [r, g, b, 1] as const)(new Color("#0a0506"));

function boot() {
  const html = document.documentElement;
  const flags = parseFlags(location.search);
  performance.mark("lap:flags");
  // The watchdog may lower both while the lap runs.
  let tier = chooseTier(flags, { coarse: matchMedia("(pointer: coarse)").matches, minDim: Math.min(innerWidth, innerHeight) });
  if (flags.clean) html.classList.add("clean");

  const canvas = document.getElementById("gl") as HTMLCanvasElement;
  let fx = fxFor(tier, flags.fx);
  let stage: Stage;
  try {
    stage = createStage(canvas, tier, fx);
  } catch {
    // The gate found WebGL2, but the renderer couldn't start: the basic portfolio has everything.
    location.replace(`basic.html${location.hash}`);
    return;
  }
  const world = buildWorld(tier, stage.renderer, stage.scene);
  stage.scene.add(world.group);
  stage.before = world.before;
  stage.resized = world.resize;
  stage.resize();
  performance.mark("lap:stage");
  new ResizeObserver(() => stage.resize()).observe(canvas);

  const track = document.getElementById("track") as HTMLElement;
  const stops = [...track.querySelectorAll<HTMLElement>(".stop")];
  const measure = (): Bounds => ({
    tops: stops.map((s) => s.getBoundingClientRect().top + scrollY),
    end: Math.max(0, html.scrollHeight - innerHeight),
  });
  let bounds = measure();
  let trackHeight = track.offsetHeight;
  // The words: each panel stands still while its shot is on, and is gone while the car drives.
  // Set when the keyboard has moved the focus: "near" within the panel on screen, "far" to another.
  let arrived: false | "near" | "far" = false;
  const panels = createPanels(track, (elsewhere) => (arrived = elsewhere ? "far" : "near"));

  const pages = createPages(panels.leaves);

  const acts = createActs(document);

  const progress = new Progress();
  // A jump (a deep link, ?s, the page settling at load) puts the camera straight there,
  // rather than flying the lap between.
  let jumped = true;
  // The lap was put where it is since the last drawn frame.
  let cut = false;
  const settle = () => {
    progress.target = tFromBounds(scrollY, bounds);
    progress.snap();
    jumped = true;
  };
  const scrollToY = (top: number) => scrollTo({ top, behavior: "instant" });

  // Home and End go straight to the ends of the lap: the browser would glide there a little each frame,
  // and the camera fly the whole lap. In one step, the frame sees the jump and cuts there inside the warp.
  addEventListener("keydown", (e) => {
    if ((e.key !== "Home" && e.key !== "End") || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (html.hasAttribute("data-dialog")) return;
    if ((e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;
    e.preventDefault();
    scrollToY(e.key === "Home" ? 0 : html.scrollHeight);
  });

  /** Go straight to a keyframe (a number) or to an element by id, with the camera already there. */
  function jump(key: string | number) {
    bounds = measure();
    if (typeof key === "number") {
      const k = KEYFRAMES[Math.min(Math.max(0, Math.floor(key)), KEYFRAMES.length - 1)];
      scrollToY(scrollFromT(k.at, bounds));
    } else {
      document.getElementById(key)?.scrollIntoView({ block: "start", behavior: "instant" });
    }
    settle();
  }

  // Where to start: ?s, then ?chapter, then the address's #hash; otherwise wherever the page is.
  // An old address (/#work, /#top, /#try) lands where that part of the page now is.
  const hash = startId(location.hash);
  const start: string | number | undefined = flags.s ?? flags.chapter ?? (hash || undefined);
  if (start !== undefined) jump(start);
  else settle();
  // The old /#try was the checker: in the pit lane now, with its sheet open. Opened once the page has loaded: the
  // browser's own handling of the address's #try (after the page is parsed) focuses the page, and would
  // take focus from the sheet's heading.
  if (flags.s === undefined && !flags.chapter && hashId(location.hash) === "try") {
    const openChecker = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-opens="try"]')?.click());
    if (document.readyState === "complete") openChecker();
    else addEventListener("load", openChecker, { once: true });
  }

  // The browser may restore a reload's scroll position at load: start there too, unless the reader has
  // already begun to scroll.
  let touched = false;
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(type, () => (touched = true), { once: true, passive: true });
  if (document.readyState !== "complete")
    addEventListener(
      "load",
      () => {
        bounds = measure();
        if (!touched) settle();
      },
      { once: true }
    );

  // A new viewport size (a rotated phone, a resized window) resizes the sections: keep the reader's
  // place in the lap rather than their pixel offset. A phone's address bar showing or hiding leaves the
  // sections alone (they're sized in svh), so it changes nothing. Content that grows on its own (the
  // checker's result) re-measures without moving anyone.
  addEventListener("resize", () => {
    const keep = progress.target;
    bounds = measure();
    if (Math.abs(track.offsetHeight - trackHeight) > 1) {
      trackHeight = track.offsetHeight;
      scrollToY(scrollFromT(keep, bounds));
    }
  });
  new ResizeObserver(() => {
    bounds = measure();
    trackHeight = track.offsetHeight;
  }).observe(track);

  // Pointer parallax, on fine pointers only: the camera leans up to 1.5° towards the pointer.
  const sway = new Spring2();
  // And the car turns to it, with a weight of its own (set/hover.ts); not while time is held still.
  const swing = new Swing();
  let px = 0;
  let py = 0;
  // And it leaves liquid behind (look/liquid.ts), in the section's colour.
  const liquid = createLiquid();
  const follow1 = createFollower();
  const hue = new Color();
  let hueOf = "";
  const readHue = () => {
    const now = `${html.dataset.at} ${html.dataset.project}`;
    if (now === hueOf) return;
    hueOf = now;
    hue.set(getComputedStyle(html).getPropertyValue("--hue").trim() || "#fff");
  };
  let pointer: [number, number] | null = null;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  if (matchMedia("(pointer: fine)").matches) {
    addEventListener("pointermove", (e) => {
      px = (e.clientX / innerWidth) * 2 - 1;
      py = (e.clientY / innerHeight) * 2 - 1;
      pointer = e.pointerType === "touch" ? null : [e.clientX / innerWidth, 1 - e.clientY / innerHeight];
    }, { passive: true });
    html.addEventListener("pointerleave", () => {
      px = py = 0;
      pointer = null;
    });
    addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch" && !calm.matches && stateOver(e.target as Element | null) !== "text") liquid.splash();
    }, { passive: true });
  }
  // The particles scatter from it, and from a finger that scrolls (set/scatter.ts).
  const scatter = createScatter();
  let finger: [number, number] | null = null;
  const follow = (e: TouchEvent) => {
    const t = e.touches[0];
    finger = t ? [t.clientX / innerWidth, 1 - t.clientY / innerHeight] : null;
  };
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) addEventListener(type, follow, { passive: true });

  // The scene stays behind its veil until the visitor's first chapter is in (or a while), a bar counting it.
  let firstFrame!: () => void;
  let chapterIn!: () => void;
  const loader = mountLoader(document, {
    progress: () => queue?.progress().first ?? 0,
    settled: new Promise((r) => (chapterIn = r)),
    firstFrame: new Promise((r) => (firstFrame = r)),
  });
  const finale = createFinale(document.querySelector<HTMLElement>(".stop-contact .panel")!);
  // Sound is off until the visitor chooses it; its code loads only once they do.
  const sound = mountSound(document, { tier, load: () => import("./sound/sound"), songs: { lap: SONG, paddock: PADDOCK_SONG }, ask: loader.gone });
  mountIntro(document, { progress: () => queue?.progress().first ?? 0, ready: loader.ready });
  // Read as each frame ends: a reflection made between frames is no part of either.
  let drawn = { calls: 0, triangles: 0 };
  const debug: LapDebug = {
    t: 0,
    target: 0,
    velocity: 0,
    chapter: 0,
    cuts: 0,
    keys: KEYFRAMES.map((f) => f.at),
    frames: 0,
    time: 0,
    props: "loading",
    surfaces: "loading",
    parts: () => queue?.state() ?? {},
    set: () => world.state(),
    firstCompiles: -1,
    lateCompiles: [],
    info: () => {
      const { memory } = stage.renderer.info;
      return { ...drawn, geometries: memory.geometries, textures: memory.textures };
    },
    swing: () => ({ zone: swings.zone, busy: swings.busy }),
    look: () => ({ passes: [...stage.post.passes], ...passageAt(progress.value), warp: warpStrength, scattered: scatter.alive, liquid: liquid.alive }),
    screens: () => screens?.state() ?? null,
    pins: () => pinState(),
    tower: () => screens?.tower() ?? null,
    jump,
    to: (t) => {
      bounds = measure();
      scrollToY(scrollFromT(t, bounds));
      settle();
    },
    redraw: () => (stage.stale = true),
    launch: () => world.launch,
    sound: sound.debug,
    get tier() {
      return tier;
    },
    get scene() {
      return html.dataset.scene === "ready" ? ("ready" as const) : ("loading" as const);
    },
  };
  window.__lap = debug;
  const meter = flags.perf ? perfMeter() : undefined;

  const base = import.meta.env.BASE_URL;

  /** The ambient occlusion, in a chunk of its own, last of the passes: never on the low tier. */
  const loadAoLater = () =>
    fx.includes("ao")
      ? import("./look/ao")
          .then(({ createAo }) => stage.post.add(createAo(stage.renderer)))
          .then(() => void (stage.stale = true))
          .catch((e: unknown) => console.warn("The ambient occlusion didn't load, so the lap draws without it.", e))
      : undefined;
  /** The depth of field, in a chunk of its own once the start chapter's parts are in (spec 9): never on the low tier. */
  const loadDofLater = () =>
    fx.includes("dof")
      ? import("./look/dof")
          .then(({ createDof }) => {
            return stage.post.add(createDof(stage.renderer, tier === "high" ? 1 : 0.5));
          })
          .then(() => void (stage.stale = true))
          .catch((e: unknown) => console.warn("The depth of field didn't load, so the lap draws without it.", e))
      : undefined;

  /** The streaks and the lens dirt, in a chunk of their own after the depth of field: never on the low tier. */
  const loadStreaksLater = () =>
    fx.includes("streaks") || fx.includes("dirt")
      ? import("./look/streaks")
          .then(async ({ createStreaks, lensDirt }) => {
            if (fx.includes("streaks")) await stage.post.add(createStreaks(stage.renderer));
            if (fx.includes("dirt")) stage.post.setDirt(lensDirt());
            stage.stale = true;
          })
          .catch((e: unknown) => console.warn("The streaks didn't load, so the lap draws without them.", e))
      : undefined;

  /** The passes that come in chunks of their own, one after the other. */
  const loadPassesLater = () => void Promise.resolve(loadDofLater()).finally(loadStreaksLater).finally(loadAoLater);

  /** The recordings on the screens, in a chunk of their own once the start chapter's parts are in. */
  let screens: Screens | undefined;
  const loadScreensLater = () =>
    import("./set/screens")
      .then(({ createScreens }) => {
        screens = createScreens(world.group, tier, base);
        stage.stale = true;
      })
      .catch((e: unknown) => console.warn("The screens didn't load, so they stay dark.", e));
  /** The projects' places, in a chunk of their own too. */
  const loadPlacesLater = () =>
    import("./set/places")
      .then(({ buildPlaces }) => world.places(buildPlaces(isLight(tier)), stage.compile))
      .then(() => void (stage.stale = true))
      .catch((e: unknown) => console.warn("The projects' places didn't load, so the car stands in the dark.", e));
  // After a lost GPU context, what was made on it is made again.
  canvas.addEventListener("webglcontextrestored", () => {
    world.refresh();
    if (firstIn) reflectAhead();
    stage.stale = true;
  });
  const programs = () => (stage.renderer.info.programs ?? []) as { id: number; name: string }[];

  /** The words' pages in the picture itself, where the browser can hand them over (panes.ts): in a chunk of its own, for a
      mouse on a wide screen, once the scene is in. */
  let panes: ReturnType<typeof createPanes> | undefined;
  let repainted = false;
  const roomy = matchMedia("(pointer: fine) and (min-width: 60rem) and (min-height: 38rem)");
  const loadPanesLater = () =>
    fx.includes("liquid") && !flags.still && flags.pages !== "css" && roomy.matches
      ? import("./panes")
          .then(({ canDrawPages, createPanes }) => {
            if (canDrawPages()) panes = createPanes(panels.leaves, () => (repainted = true));
          })
          .catch((e: unknown) => console.warn("The words' pages stay on the page.", e))
      : undefined;
  void loader.ready.then(() => setTimeout(() => void loadPanesLater(), 1000));

  /** The other sets' reflections, one at a time while the lap rests and the page is idle, so neither a chapter
      line nor a scroll stalls for them. One reached before its turn is made as its chapter comes. */
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
  const reflectAhead = (): void =>
    void idle(() => {
      if (stage.lost) return;
      const resting = progress.velocity === 0 && progress.value === progress.target;
      if (!resting || world.ahead()) setTimeout(reflectAhead, 150);
    });

  /** Everything after the first frame, in parts (the car, the asphalt's grain, the camera), the visitor's
      chapter first, then ahead in lap order, re-ordered as they move. */
  let queue: Queue | undefined;
  let firstIn = false;
  let passesIn = false;
  const loadLater = async () => {
    const { loadPart } = await import("./loading/load");
    const parts = lapParts({ tier, sizes: readSizes(document) });
    const redraw = () => (stage.stale = true);
    const settled = (ids: string[]) => {
      const states = ids.map((id) => queue!.state()[id]);
      return states.every((s) => s === "loaded") ? "loaded" : states.every((s) => s === "loaded" || s === "failed") ? "partial" : "loading";
    };
    queue = createQueue({
      parts,
      start: chapterAt(progress.target).index,
      load: (part, bytes) => {
        // Its downloads report their bytes as they come, file by file.
        const seen = new Map<string, number>();
        const report = (url: string, e: ProgressEvent) => {
          bytes(e.loaded - (seen.get(url) ?? 0));
          seen.set(url, e.loaded);
        };
        return loadPart(part, { renderer: stage.renderer, world, base, compile: stage.compile, redraw }, report).catch((e: unknown) => {
          console.warn(`The lap couldn't load the ${part.id}, so it goes on without it.`, e);
          return false;
        });
      },
      onSettle: () => {
        redraw();
        debug.props = settled(["car", "camera"]);
        debug.surfaces = settled(["asphalt"]);
      },
    });
    void queue.first.then(() => {
      firstIn = true;
      chapterIn();
      void loader.gone.then(reflectAhead);
    });
    // The heavier passes and the recordings leave the start chapter the connection, but not for ever: a file
    // of its that never answers mustn't keep the screens dark.
    void Promise.race([queue.first, new Promise((r) => setTimeout(r, REST_WAIT_MS))]).then(() => {
      passesIn = true;
      loadPassesLater();
      void loadScreensLater();
      void loadPlacesLater();
    });
  };

  let last = performance.now();
  let first = true;
  // The chapter the loading last ordered itself from.
  let focused = -1;
  // At rest the lap still draws, at most 30 frames a second (the grain, the dust, the breathing);
  // while something moves, every frame the screen gives (the low tier: 30 at most). Nothing with ?still,
  // and nothing at all in a hidden tab.
  let gate = frameGate(tier);
  // Slow frames while the lap moves lower its tier, and at the lowest offer the basic page: only where the
  // lap chose its own tier, or ?watchdog asks for it. It starts once the scene has been in for 2 s.
  const watched = flags.watchdog !== undefined || (!flags.q && !flags.force3d);
  let watchdog: ReturnType<typeof createWatchdog> | undefined;
  if (watched) void loader.ready.then(() => setTimeout(() => (watchdog = createWatchdog(tier)), 2000));
  // When the last drawn frame came, if the camera had moved in it.
  let movedAt = NaN;
  // A lighter tier being made ready, and then the change itself, which waits for the next frame drawn: it
  // empties the canvas, and one emptied after its frame would show black.
  let dropping = false;
  let swapTier: (() => void) | undefined;
  const offer = slowNotice();
  // Nothing drawn by the time the loader gave up: the basic page, with the text already here.
  if (watched) void loader.ready.then(() => first && offer.show(stops[chapterAt(progress.target).index].id));
  const watch = (now: number, moved: boolean) => {
    const since = moved ? now - movedAt : NaN;
    movedAt = moved ? now : NaN;
    if (!watchdog || dropping || Number.isNaN(since)) return;
    const verdict = watchdog.sample(typeof flags.watchdog === "number" ? flags.watchdog : since, refreshMs);
    if (verdict === "keep") return;
    if (verdict === "offer") return offer.show(stops[debug.chapter].id);
    const next = verdict.drop;
    const nextFx = fxFor(next, flags.fx);
    dropping = true;
    void stage.prepareTier(next, nextFx).then((change) => {
      swapTier = () => {
        change();
        tier = next;
        world.retier(next);
        fx = nextFx;
        gate = frameGate(next);
        dropping = false;
        if (passesIn) loadPassesLater();
      };
      stage.stale = true;
    });
  };
  let time = flags.time ?? 0;
  // A drawn frame's cost is known at the next frame: its CPU time, or how late the next frame came past the
  // screen's refresh, learnt from the frames that drew nothing.
  let drew = false;
  let cpuMs = 0;
  let refreshMs = 1000 / 60;
  // Resting frames wait for the start chapter's parts to settle, or a while.
  const loaded = () => firstIn;
  let firstAt = NaN;
  // What the last drawn frame showed: a frame that changes none of these is an ambient one.
  let drawnT = NaN;
  let drawnX = NaN;
  let drawnY = NaN;
  // How much of the picture the finish has taken: the page behind the canvas is black.
  let drawnBlack = 0;
  let shown = "1";
  let drawnTarget = NaN;
  const MOVED = 1e-6;
  // In the sectors the camera swings from shot to shot in its own time, and the words go with it.
  const swings = createSwings();
  // The speed warp at each chapter line; the lap keeps drawing while it fades, then once more at 0.
  const warp = createWarp();
  let warpStrength = 0;
  function frame(now: number) {
    const dt = (now - last) / 1000;
    last = now;
    // A tab coming back after minutes away resumes where it left off, not minutes later.
    if (!flags.still) time += Math.min(Math.max(dt, 0), 0.25);
    debug.time = time;
    const ms = dt * 1000;
    if (drew) gate.cost(frameCost(cpuMs, ms, refreshMs));
    else if (ms > 0 && ms < 100) refreshMs += 0.1 * (ms - refreshMs);
    drew = false;
    const target = tFromBounds(scrollY, bounds);
    // A jump across two or more chapter lines (a map link, "Another lap", Home, End) cuts there inside a
    // full warp instead of flying the lap between; never at boot, where a deep link lands without one. So
    // does the keyboard's focus going to another panel; within one, its words only roll there at once.
    const far = isCut(progress.target, target) || arrived === "far";
    if (!first && !jumped && (far || arrived)) {
      progress.target = target;
      progress.snap();
      if (far) {
        jumped = true;
        warp.kick();
        debug.cuts++;
      }
    } else progress.target = target;
    arrived = false;
    progress.step(dt);
    sway.step(px, py, dt);
    if (!flags.still) swing.step(px, py, dt);
    // Not under the startup screen or a sheet, nor once the finish is black.
    const covered = html.dataset.intro === "";
    const open = html.hasAttribute("data-dialog");
    const free = !(flags.still || drawnBlack === 1 || covered || open);
    scatter.step(free ? (finger ?? pointer) : null, innerWidth / innerHeight, dt);
    if (scatter.alive) stage.stale = true;
    // It runs over the startup screen too, and over the finish's black.
    const wet = stage.post.passes.includes("liquid");
    if (wet) {
      liquid.step(follow1(flags.still || open || calm.matches ? null : pointer, dt), innerWidth / innerHeight, dt);
      if (liquid.alive) readHue();
    }
    debug.t = progress.value;
    debug.target = progress.target;
    debug.velocity = progress.velocity;
    debug.chapter = chapterFromScroll(scrollY, bounds);
    if (debug.chapter !== focused) {
      focused = debug.chapter;
      queue?.focus(focused);
      offer.at(stops[focused].id);
    }
    const swung = swings.busy;
    swings.step(progress.target, progress.value, dt, jumped || first);
    if (swung || swings.busy) stage.stale = true;
    panels.update(scrollFromT(swings.seen, bounds), !jumped && !first);
    const turned = pages.step(scrollFromT(swings.seen, bounds) / innerHeight, flags.still ? 0 : sway.x, flags.still ? 0 : sway.y, jumped || first ? 0 : dt);
    acts(progress.value, !jumped && !first);
    sound.update({ t: progress.value, velocity: progress.velocity, chapter: debug.chapter, launch: world.launch, since: world.landing.since });
    // A screen whose frame changed (the lap moved, or a frame came in) draws the lap.
    if (screens?.update(progress.value)) stage.stale = true;
    // Once the finish is black, the pointer sways nothing that can be seen.
    const moved = progress.value !== drawnT || (drawnBlack < 1 && (Math.abs(sway.x - drawnX) > MOVED || Math.abs(sway.y - drawnY) > MOVED));
    const warped = warpStrength > 0;
    warpStrength = fx.includes("warp") ? warp.step(progress.value, progress.velocity, dt, jumped || first) : 0;
    if (jumped) {
      jumped = false;
      cut = true;
      stage.stale = true;
    }
    // The finish counts its lights and launches the car in its own time, and a landing settles in its.
    if (world.launch.busy || world.landing.busy || (!flags.still && drawnBlack < 1 && swing.busy(px, py)) || progress.target !== drawnTarget) stage.stale = true;
    const raised = lift(dt);
    if (raised?.moving) stage.stale = true;
    const way = passageAt(progress.value);
    const at = swings.pose;
    // A tool's name is short: on a tall screen the car needn't go as far up for it as for the words beside a part.
    const named = LINES.some((l) => l.stop === chapterAt(swings.seen).index) ? 0.45 * (1 - Math.min(1, Math.abs(at.shift))) : 0;
    // The car falls first, and the camera after it.
    const pose: Pose = { ...at, pos: [at.pos[0], at.pos[1] + way.lag, at.pos[2]], centre: Math.max(alone(way), named) };
    updateHud({ index: chapterAt(progress.value).index, t: progress.value, velocity: progress.velocity, car: world.launch.speed || kmh(way) }, now);
    const want = moved || stage.stale || warped || warpStrength > 0 ? "motion" : flags.still || drawnBlack === 1 || !restReady(loaded(), now - firstAt) ? undefined : "ambient";
    // With nothing but the liquid to see, only that is drawn.
    const over = (wet && liquid.alive) || (panes !== undefined && (turned || repainted));
    const only = over && want !== "motion" && !first && (covered || drawnBlack === 1);
    // Sharp as the page itself, or it stays the page.
    const sharp = panes !== undefined && roomy.matches && wet && !stage.lost && stage.renderer.getPixelRatio() >= Math.min(2, devicePixelRatio) - 0.01;
    if (panes && !sharp) panes.drop();
    const leaves = () => ((repainted = false), sharp ? panes!.sheets(covered) : undefined);
    if (!stage.lost && !document.hidden && only) {
      stage.pour({ leaves: covered ? (leaves(), undefined) : leaves(), liquid, hue: [hue.r, hue.g, hue.b], cover: covered ? INTRO : [0, 0, 0, 1], seed: debug.frames++ });
    } else if (!stage.lost && !document.hidden && (want || over) && gate(now, want === "ambient" && !over ? "ambient" : "motion")) {
      swapTier?.();
      swapTier = undefined;
      world.set(progress.value, flags.still ? time + 10 : time, pose.pos, { still: flags.still, scroll: progress.target, there: loaded() && html.dataset.scene === "ready", cut, raised: raised?.parts, face: swing.face, shift: pose.shift });
      cut = false;
      // The car throws them outward as it comes down, and as it is launched.
      const { gone } = world.launch;
      scatter.burst(gone > 0 ? launchedFor(gone) : world.landing.since);
      drawnTarget = progress.target;
      const { black } = world.launch;
      if (black !== drawnBlack) drawnBlack = black;
      finale(black);
      const b = flags.still ? { x: 0, y: 0 } : breath(time);
      const began = performance.now();
      const programsBefore = first || flags.force3d ? new Set(programs().map((p) => p.id)) : undefined;
      // A landing jolts the camera a little, with the car.
      const { sink } = world.landing;
      stage.render(sink ? { ...pose, pos: [pose.pos[0], pose.pos[1] - 0.45 * sink, pose.pos[2]] } : pose, { x: sway.x + b.x, y: sway.y + b.y }, {
        grade: gradeFor(progress.value, flags.grade),
        warp: warpStrength,
        rush: fx.includes("warp") ? swings.rush : 0,
        focus: pose.focus,
        deep: pose.deep,
        seed: debug.frames,
        time,
        leaves: covered ? (leaves(), undefined) : leaves(),
        liquid,
        hue: [hue.r, hue.g, hue.b],
        cover: covered ? INTRO : [0, 0, 0, wet ? 1 - (1 - black) ** 2.2 : 0],
        haze: world.haze,
      });
      const { calls, triangles } = stage.renderer.info.render;
      drawn = { calls, triangles };
      if (programsBefore) {
        const made = programs().filter((p) => !programsBefore.has(p.id));
        if (first) debug.firstCompiles = made.length;
        else debug.lateCompiles.push(...made.map((p) => p.name));
      }
      // The labels on the car follow the camera as drawn.
      updatePins(stage.camera, world, canvas);
      cpuMs = performance.now() - began;
      drew = true;
      watch(now, moved);
      drawnT = progress.value;
      drawnX = sway.x;
      drawnY = sway.y;
      debug.frames++;
      if (first) {
        first = false;
        firstAt = now;
        html.dataset.lap = "running";
        performance.mark("lap:first-frame");
        firstFrame();
        if (flags.perf) reportBoot(flags);
        void loadLater().catch((e: unknown) => console.warn("The lap couldn't start loading its models and surfaces.", e));
      }
    }
    if (!first) html.toggleAttribute("data-liquid", wet);
    // The finish's black: in the picture where there is liquid to run over it, or else the page's own behind it.
    const seen = String(!wet ? 1 - drawnBlack : drawnBlack === 1 && !liquid.alive && !panes ? 0 : 1);
    if (seen !== shown) canvas.style.opacity = shown = seen;
    meter?.(dt);
    requestAnimationFrame(frame);
  }
  // Every shader the first frame needs, compiled first and in parallel where the browser allows: compiled
  // one by one inside the first draw, they held a phone's main thread for half a second.
  // The sets that aren't on show are compiled with the one that is, so no chapter line stalls.
  world.set(progress.value, time, PATH(progress.value).pos, { still: flags.still, scroll: progress.value });
  world.all(true);
  void stage.compileAll().then(() => requestAnimationFrame(frame));
  world.all(false);
}

/** The notice that the lap runs slowly here, with the way to the basic page (at the chapter the visitor is
    in) and the way to stay: shown at most once a visit, and never taking the focus. */
function slowNotice() {
  const el = document.querySelector<HTMLElement>("[data-slow]");
  const link = el?.querySelector("a");
  const KEY = "lap-slow";
  const seen = () => {
    try {
      return sessionStorage.getItem(KEY) === "seen";
    } catch {
      return false;
    }
  };
  el?.querySelector("[data-stay]")?.addEventListener("click", () => {
    const focused = el.contains(document.activeElement);
    el.hidden = true;
    // A keyboard user lands back in the chapter they're reading.
    const section = focused ? document.getElementById(chapter) : null;
    if (section) section.tabIndex = -1;
    section?.focus({ preventScroll: true });
  });
  let chapter = "";
  const at = (id: string) => {
    chapter = id;
    link?.setAttribute("href", `basic.html#${id}`);
  };
  return {
    at,
    show(chapter: string) {
      if (!el || seen()) return;
      at(chapter);
      el.hidden = false;
      try {
        sessionStorage.setItem(KEY, "seen");
      } catch {
        // Blocked storage: it may show again on the next page load.
      }
    },
  };
}

/** ?perf: how long each boot step took, in the console. */
function reportBoot(flags: Flags) {
  const steps: [string, string, string][] = [
    ["flags", "lap:start", "lap:flags"],
    ["stage", "lap:flags", "lap:stage"],
    ["first frame", "lap:stage", "lap:first-frame"],
    ["boot", "lap:start", "lap:first-frame"],
  ];
  const rows = Object.fromEntries(steps.map(([name, a, b]) => [name, Math.round(performance.measure(`lap:${name}`, a, b).duration)]));
  console.info("[lap] boot ms", { ...rows, "since navigation": Math.round(performance.now()) }, flags);
}

/** ?perf: a small frames-per-second and frame-time readout, refreshed twice a second. */
function perfMeter() {
  const el = document.createElement("div");
  el.className = "perf";
  el.setAttribute("aria-hidden", "true");
  document.body.append(el);
  let frames = 0;
  let time = 0;
  return (dt: number) => {
    frames++;
    time += dt;
    if (time >= 0.5) {
      el.textContent = `${Math.round(frames / time)} fps · ${((time / frames) * 1000).toFixed(1)} ms`;
      frames = 0;
      time = 0;
    }
  };
}
