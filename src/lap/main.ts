import { Vector3 } from "three";
import { breath, frameCost, frameGate, REST_WAIT_MS, restReady } from "./ambient";
import { chapterAt, chapterFromScroll, scrollFromT, tFromBounds, type Bounds } from "./chapters";
import { bindDialogs } from "./dialog";
import { bindPins, overlays, pinState, updatePins } from "./pins";
import { carriedState, threadAt, updateThread, type Carried } from "./thread";
import { garageAt } from "./garages";
import { hashId, parseFlags, startId, type Flags } from "./flags";
import { fxFor, type FxName } from "./look/fx";
import { applyGrade, gradeFor } from "./look/grade";
import { createWarp, isCut } from "./look/warp";
import { updateHud } from "./hud";
import { fitPanels, keepFocusInView } from "./panels";
import { revealPanels } from "./reveal";
import { mountCursor } from "./cursor";
import { mountSound, type SoundDebug } from "./sound/switch";
import { KEYFRAMES, PATH } from "./path";
import { Progress, Spring2 } from "./progress";
import { createStage, type Stage } from "./stage";
import { chooseTier, type Tier } from "./tier";
import { createWatchdog } from "./watchdog";
import { mountLoader } from "./loading/loader";
import { lapParts, readPhotos, readSizes, type Part } from "./loading/parts";
import { createQueue, type PartState, type Queue } from "./loading/queue";
import { buildWorld } from "./world";
import type { ScreenState, Screens } from "./world/screens";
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
  /** Frames drawn so far: every frame while something moves, 30 a second at rest (none with ?still, or in a
      hidden tab). */
  frames: number;
  /** The ambient clock, in seconds: what moves at rest moves with it. It stands still with ?still. */
  time: number;
  /** The speed trace: its pen's bin, the bins drawn, and the bin the pen is heading for. */
  trace(): { head: number; drawn: number; pen: number };
  /** The modelled props: loading after the first frame, then all loaded or some missing (their boxes stay). */
  props: "loading" | "loaded" | "partial";
  /** Each part the lap loads after its first frame (a prop file, a photo, a set of surfaces) and how it
      stands: the visitor's chapter loads first, then ahead in lap order. */
  parts(): Record<string, PartState>;
  /** The photos placed on the boards, once they have all settled (−1 until then). */
  photos: number;
  /** The scanned surfaces and the night sky's light: loading, then all loaded or some
      missing (their surfaces stay as they were). */
  surfaces: "loading" | "loaded" | "partial";
  /** The maps on the road's material: its colour, normals, roughness, and the night sky it reflects. */
  surfaceMaps(): string[];
  /** The night sky the road reflects: its texture's id, new each time it is made (after a lost GPU context). */
  sky(): string | null;
  /** Shaders compiled while drawing the first frame with the surfaces (−1 until it is drawn): none, when they
      were compiled before they swapped in. */
  surfaceCompiles: number;
  /** Shaders compiled while drawing the very first frame (−1 until it is drawn): none, when they were all
      compiled before it. */
  firstCompiles: number;
  /** Each landmark's grey box, by name, and whether it shows. */
  boxes(): Record<string, boolean>;
  /** The last frame's draw calls and triangles (every pass counted), and the geometries and textures on the GPU. */
  info(): { calls: number; triangles: number; geometries: number; textures: number };
  /** The look: the passes running, the grade's chapters and how far it has blended from one to the
      next, and the warp's strength. */
  look(): { passes: FxName[]; from: string; to: string; blend: number; warp: number };
  /** The pit-lane garage the camera is at (its project's index), −1 elsewhere. */
  garage: number;
  /** The recordings on the screens (null until their chunk loads, after the start chapter's parts): each one's frame
      drawn, frames in, frames in all, draws so far, and for the bridge the totals it shows. */
  screens(): Record<ToolStop, ScreenState> | null;
  /** The garages' pins: each one's name, where it stands on screen (CSS pixels), and whether it shows. */
  pins(): { name: string; x: number; y: number; shown: boolean }[];
  /** What the thread carries where the camera is, and which of its words show. */
  thread(): Carried[];
  carried(): { text: string; box: boolean; shown: boolean }[];
  /** The timing tower's rows, top down, and how many are lit (null until they're painted). */
  tower(): { rows: { skill: string; shared: boolean }[]; lit: number } | null;
  jump(key: string | number): void;
  redraw(): void;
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
// The sheets open from the lap's own buttons; the pins over the garages open them through the list's
// buttons, so focus comes back to the list, not to a pin hidden from screen readers.
bindDialogs(document.getElementById("track")!);
bindPins((button) => button.click());
// The checker's code, the first time its sheet opens: the lap's first frame doesn't wait on it.
document.getElementById("try")?.addEventListener("sheet:open", () => void import("../mount-checker").then((m) => m.mountCheckerWhenReady()), { once: true });
fitPanels();
keepFocusInView();
// Each panel's text fades up the first time it arrives (it is in the page, at full strength, all along).
revealPanels();
// A ring for mice, trackpads and pens.
mountCursor();
boot();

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
  const world = buildWorld(tier);
  stage.scene.add(world.group);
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

  const progress = new Progress();
  // A jump (a deep link, ?s, the page settling at load) puts the camera straight there: the speed trace
  // starts afresh from that point rather than drawing the jump.
  let jumped = true;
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
  // The old /#try was the checker: Sector 1, with its sheet open. Opened once the page has loaded: the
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
  let px = 0;
  let py = 0;
  if (matchMedia("(pointer: fine)").matches) {
    addEventListener("pointermove", (e) => {
      px = (e.clientX / innerWidth) * 2 - 1;
      py = (e.clientY / innerHeight) * 2 - 1;
    }, { passive: true });
    html.addEventListener("pointerleave", () => (px = py = 0));
  }

  // The scene stays behind its veil until the visitor's first chapter is in (or a while), a bar counting it.
  let firstFrame!: () => void;
  let chapterIn!: () => void;
  const loader = mountLoader(document, {
    progress: () => queue?.progress().first ?? 0,
    settled: new Promise((r) => (chapterIn = r)),
    firstFrame: new Promise((r) => (firstFrame = r)),
  });
  // Sound is off until the visitor chooses it; its code loads only once they do.
  const sound = mountSound(document, { tier, load: () => import("./sound/sound"), ask: loader.gone });
  const debug: LapDebug = {
    t: 0,
    target: 0,
    velocity: 0,
    chapter: 0,
    cuts: 0,
    keys: KEYFRAMES.map((f) => f.at),
    frames: 0,
    time: 0,
    trace: () => world.trace(),
    props: "loading",
    parts: () => queue?.state() ?? {},
    photos: -1,
    surfaces: "loading",
    surfaceMaps: () => {
      const road = world.group.getObjectByName("road") as { material?: Record<string, unknown> } | undefined;
      return ["map", "normalMap", "roughnessMap", "envMap"].filter((k) => road?.material?.[k]);
    },
    sky: () => {
      const road = world.group.getObjectByName("road") as { material?: { envMap?: { uuid: string } | null } } | undefined;
      return road?.material?.envMap?.uuid ?? null;
    },
    surfaceCompiles: -1,
    firstCompiles: -1,
    info: () => {
      const { render, memory } = stage.renderer.info;
      return { calls: render.calls, triangles: render.triangles, geometries: memory.geometries, textures: memory.textures };
    },
    look: () => ({ passes: [...stage.post.passes], from: graded.from, to: graded.to, blend: graded.blend, warp: warpStrength }),
    boxes: () => Object.fromEntries(world.group.children.filter((o) => o.name.startsWith("landmark:")).map((o) => [o.name, o.visible])),
    garage: -1,
    screens: () => screens?.state() ?? null,
    pins: () => pinState(),
    thread: () => threadAt(progress.value),
    carried: () => carriedState(),
    tower: () => screens?.tower() ?? null,
    jump,
    redraw: () => (stage.stale = true),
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

  /** The depth of field, in a chunk of its own once the start chapter's parts are in (spec 9): never on the low tier. */
  const loadDofLater = () =>
    fx.includes("dof")
      ? import("./look/dof")
          .then(({ createDof }) => {
            stage.post.add(createDof(stage.renderer, tier === "high" ? 1 : 0.5));
            stage.stale = true;
          })
          .catch((e: unknown) => console.warn("The depth of field didn't load, so the lap draws without it.", e))
      : undefined;

  /** The streaks and the lens dirt, in a chunk of their own after the depth of field: never on the low tier. */
  const loadStreaksLater = () =>
    fx.includes("streaks") || fx.includes("dirt")
      ? import("./look/streaks")
          .then(({ createStreaks, lensDirt }) => {
            if (fx.includes("streaks")) stage.post.add(createStreaks(stage.renderer));
            if (fx.includes("dirt")) stage.post.setDirt(lensDirt());
            stage.stale = true;
          })
          .catch((e: unknown) => console.warn("The streaks didn't load, so the lap draws without them.", e))
      : undefined;

  /** The passes that come in chunks of their own, one after the other. */
  const loadPassesLater = () => void Promise.resolve(loadDofLater()).finally(loadStreaksLater);

  /** The recordings on the screens, in a chunk of their own once the start chapter's parts are in. */
  let screens: Screens | undefined;
  const loadScreensLater = () =>
    import("./world/screens")
      .then(({ createScreens }) => {
        screens = createScreens(world.group, tier, base);
        stage.stale = true;
      })
      .catch((e: unknown) => console.warn("The screens didn't load, so they stay dark.", e));
  // After a lost GPU context, the screens draw their pictures again.
  canvas.addEventListener("webglcontextrestored", () => screens?.refresh());
  // The shaders there were when surfaces swapped in, to count those the next frame compiles.
  let surfacePrograms: Set<number> | undefined;
  const programs = () => (stage.renderer.info.programs ?? []) as { id: number }[];

  /** Everything after the first frame, in parts (the props, Luvneet's photos, the scanned surfaces), each in
      its chunk: the visitor's chapter first, then ahead in lap order, re-ordered as they move. */
  let queue: Queue | undefined;
  let firstIn = false;
  let passesIn = false;
  const loadLater = async () => {
    // The hoardings are there from the start; the paddock's walls come with its model.
    const slots = () => [...world.slots.hoardings, ...world.slots.walls];
    const onWall = (slot: number) => slot >= world.slots.hoardings.length;
    let paddockIn!: () => void;
    const paddock = new Promise<void>((r) => (paddockIn = r));
    const ktx2 = () => import("./loading/ktx2");
    const entries = readPhotos(document);
    let placer: Promise<ReturnType<(typeof import("./world/photos"))["createPhotoPlacer"]>> | undefined;
    const photoPlacer = () =>
      (placer ??= Promise.all([import("./world/photos"), ktx2()]).then(([{ createPhotoPlacer, ktx2Photos }, { sharedKtx2 }]) =>
        createPhotoPlacer(slots, base, ktx2Photos(stage.renderer, sharedKtx2(stage.renderer))),
      ));
    world.group.updateMatrixWorld();
    // Where each photo hangs: its hoarding, or for the walls, the paddock's place.
    const paddockBox = world.group.children.find((o) => o.name.startsWith("landmark:paddock:"));
    const where = (slot: number): [number, number, number] => {
      const p = (onWall(slot) ? paddockBox : slots()[slot])?.getWorldPosition(new Vector3());
      return p ? [p.x, p.y, p.z] : [0, 0, 0];
    };
    const parts = lapParts({ photos: entries.map((p) => ({ id: p.id, file: p.file, at: where(p.slot) })), sizes: readSizes(document) });
    const byPhoto = new Map(entries.map((p) => [`photo:${p.id}`, p]));
    const kind = (k: Part["kind"]) => parts.filter((p) => p.kind === k);

    // Each part's downloads report their bytes as they come, file by file.
    const reporter = (bytes: (n: number) => void) => {
      const seen = new Map<string, number>();
      return (url: string, e: ProgressEvent) => {
        const was = seen.get(url) ?? 0;
        seen.set(url, e.loaded);
        bytes(e.loaded - was);
      };
    };
    const loadPart = async (part: Part, bytes: (n: number) => void): Promise<boolean> => {
      const progress = reporter(bytes);
      if (part.kind === "prop") {
        const { loadProps } = await import("./world/props");
        const files = part.files.map((f) => f.replace(/^models\//, ""));
        const r = await loadProps(world.group, `${base}models/`, undefined, stage.compile, files, progress);
        return r.failed.length === 0 && r.loaded.length > 0;
      }
      if (part.kind === "photo") {
        const entry = byPhoto.get(part.id);
        if (!entry) return false;
        // A wall's photo waits for the paddock's model, which loads just ahead of it in the same chapter.
        if (onWall(entry.slot)) await paddock;
        return (await photoPlacer()).place(entry, (e) => progress(part.files[0], e));
      }
      const { loadSurfaces } = await import("./world/surfaces");
      const r = await loadSurfaces(stage.renderer, world, base, stage.compile, part.id === "surfaces:pit" ? "pit" : "lap", progress);
      surfacePrograms = new Set(programs().map((p) => p.id));
      return r === "loaded";
    };

    // The debug values settle as each kind's parts all have.
    const settledAll = (list: Part[]) => list.every((p) => ["loaded", "failed"].includes(queue!.state()[p.id]));
    const allLoaded = (list: Part[]) => list.every((p) => queue!.state()[p.id] === "loaded");
    const report = () => {
      if (debug.props === "loading" && settledAll(kind("prop"))) debug.props = allLoaded(kind("prop")) ? "loaded" : "partial";
      if (debug.photos < 0 && settledAll(kind("photo"))) debug.photos = kind("photo").filter((p) => queue!.state()[p.id] === "loaded").length;
      if (debug.surfaces === "loading" && settledAll(kind("surfaces"))) debug.surfaces = allLoaded(kind("surfaces")) ? "loaded" : "partial";
    };
    queue = createQueue({
      parts,
      start: chapterAt(progress.target).index,
      load: (part, bytes) =>
        loadPart(part, bytes).catch((e: unknown) => {
          console.warn(`The lap couldn't load ${part.id}, so what it replaces stays as it was.`, e);
          return false;
        }),
      onSettle: (part) => {
        stage.stale = true;
        if (part.id === "prop:paddock") paddockIn();
        if (part.kind === "prop") screens?.attach();
        report();
      },
    });
    // No paddock to wait for: its walls' photos skip their missing slots.
    if (!parts.some((p) => p.id === "prop:paddock")) paddockIn();
    report();
    void queue.first.then(() => {
      firstIn = true;
      chapterIn();
    });
    // The heavier passes and the recordings leave the start chapter the connection, but not for ever: a file
    // of its that never answers mustn't keep the screens dark.
    void Promise.race([queue.first, new Promise((r) => setTimeout(r, REST_WAIT_MS))]).then(() => {
      passesIn = true;
      loadPassesLater();
      void loadScreensLater();
    });
    void queue.drained.then(() => ktx2().then(({ releaseKtx2 }) => releaseKtx2()));
  };

  let last = performance.now();
  let first = true;
  // The chapter the loading last ordered itself from.
  let focused = -1;
  // At rest the lap still draws, at most 30 frames a second (the grain, the dust, the mist, the breathing);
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
  const MOVED = 1e-6;
  let pose = PATH(0);
  let poseT = 0;
  // The speed warp at each chapter line; the lap keeps drawing while it fades, then once more at 0.
  const warp = createWarp();
  let warpStrength = 0;
  // The pit lane's list marks the project whose garage the camera is at.
  const garageItems = [...document.querySelectorAll<HTMLElement>("li[data-garage]")];
  const pitLane = stops.findIndex((s) => s.id === "pit-lane");
  const markGarage = (t: number) => {
    const { index, local } = chapterAt(t);
    const g = index === pitLane ? garageAt(local, garageItems.length) : -1;
    if (g === debug.garage) return;
    garageItems[debug.garage]?.removeAttribute("data-now");
    garageItems[g]?.setAttribute("data-now", "");
    debug.garage = g;
  };
  // The right edge of the panels' text on screen, so no pin covers it.
  const panelEls = [...document.querySelectorAll<HTMLElement>("#track .panel")];
  const textRight = () => {
    let right = 0;
    for (const el of panelEls) {
      const r = el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) right = Math.max(right, r.right);
    }
    return right;
  };
  // The chapter's colour grade, blended at the chapter lines: the fog, the sky and the composite follow it.
  let graded = gradeFor(0, flags.grade);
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
    // full warp instead of flying the lap between; never at boot, where a deep link lands without one.
    if (!first && !jumped && isCut(progress.target, target)) {
      progress.target = target;
      progress.snap();
      jumped = true;
      warp.kick();
      debug.cuts++;
    } else progress.target = target;
    progress.step(dt);
    sway.step(px, py, dt);
    debug.t = progress.value;
    debug.target = progress.target;
    debug.velocity = progress.velocity;
    debug.chapter = chapterFromScroll(scrollY, bounds);
    if (debug.chapter !== focused) {
      focused = debug.chapter;
      queue?.focus(focused);
      offer.at(stops[focused].id);
    }
    markGarage(progress.value);
    sound.update({ t: progress.value, velocity: progress.velocity, chapter: debug.chapter });
    // A screen whose frame changed (the lap moved, or a frame came in) draws the lap.
    if (screens?.update(progress.value)) stage.stale = true;
    const moved = progress.value !== drawnT || Math.abs(sway.x - drawnX) > MOVED || Math.abs(sway.y - drawnY) > MOVED;
    const warped = warpStrength > 0;
    warpStrength = fx.includes("warp") ? warp.step(progress.value, progress.velocity, dt, jumped || first) : 0;
    if (jumped) {
      jumped = false;
      world.reset(progress.value);
      stage.stale = true;
    } else if (progress.value !== poseT) {
      world.update(progress.value, progress.velocity);
    }
    if (progress.value !== poseT) {
      pose = PATH(progress.value);
      poseT = progress.value;
    }
    updateHud({ index: debug.chapter, pose, velocity: progress.velocity }, now);
    const want = moved || stage.stale || warped || warpStrength > 0 ? "motion" : flags.still || !restReady(loaded(), now - firstAt) ? undefined : "ambient";
    if (!stage.lost && !document.hidden && want && gate(now, want)) {
      swapTier?.();
      swapTier = undefined;
      world.cull(pose.pos);
      graded = gradeFor(progress.value, flags.grade);
      applyGrade(stage.scene, world.sky, graded.grade);
      world.mood(graded.grade, time);
      const b = flags.still ? { x: 0, y: 0 } : breath(time);
      const began = performance.now();
      const programsBefore = first ? new Set(programs().map((p) => p.id)) : undefined;
      stage.render(pose, { x: sway.x + b.x, y: sway.y + b.y }, { grade: graded.grade, warp: warpStrength, focus: pose.focus, seed: debug.frames, time });
      // The labels over the scene (the thread's words in the sectors, the pins round the pit lane) follow
      // the camera as drawn. What they must keep clear of is measured once, before any of them moves.
      const camChapter = chapterAt(progress.value).index;
      const labelled = camChapter >= 1 && camChapter <= pitLane + 1;
      const view = { width: innerWidth, height: innerHeight, textRight: labelled ? textRight() : 0, covers: labelled ? overlays() : [] };
      updatePins(stage.camera, view, camChapter);
      updateThread(stage.camera, view, progress.value);
      cpuMs = performance.now() - began;
      drew = true;
      watch(now, moved);
      drawnT = progress.value;
      drawnX = sway.x;
      drawnY = sway.y;
      debug.frames++;
      if (surfacePrograms) {
        const before = surfacePrograms;
        debug.surfaceCompiles = programs().filter((p) => !before.has(p.id)).length;
        surfacePrograms = undefined;
      }
      if (programsBefore) debug.firstCompiles = programs().filter((p) => !programsBefore.has(p.id)).length;
      if (first) {
        first = false;
        firstAt = now;
        html.dataset.lap = "running";
        performance.mark("lap:first-frame");
        firstFrame();
        if (flags.perf) reportBoot(flags);
        void loadLater().catch((e: unknown) => console.warn("The lap couldn't start loading its models, photos and surfaces.", e));
      }
    }
    meter?.(dt);
    requestAnimationFrame(frame);
  }
  // Every shader the first frame needs, compiled first and in parallel where the browser allows: compiled
  // one by one inside the first draw, they held a phone's main thread for half a second.
  void stage.compileAll().then(() => requestAnimationFrame(frame));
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
