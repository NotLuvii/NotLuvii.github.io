import { breath, frameCost, frameGate, REST_WAIT_MS } from "../ambient";
import { mountCursor } from "../cursor";
import { parseFlags } from "../flags";
import type { Pose } from "../keyframes";
import { mountLoader } from "../loading/loader";
import { lapParts, readSizes } from "../loading/parts";
import { loadPasses } from "../loading/passes";
import { createQueue, type Queue } from "../loading/queue";
import { fxFor } from "../look/fx";
import { gradeFor } from "../look/grade";
import { createFollower, createLiquid } from "../look/liquid";
import { createWarp } from "../look/warp";
import { chapterAt } from "../chapters";
import { createPages } from "../pages";
import { createPanels } from "../panels";
import { bindPicks } from "../pick";
import { lift, pinState, updatePins } from "../pins";
import { followPointer } from "../pointer";
import { Progress, Spring2 } from "../progress";
import type { Screens } from "../set/screens";
import { createScatter } from "../set/scatter";
import { Swing } from "../set/hover";
import { buildWorld } from "../set/world";
import { wallAt } from "../set/wall";
import { SONG } from "../sound/song";
import { mountSound } from "../sound/switch";
import { createStage, type Stage } from "../stage";
import { chooseTier, isLight, keepTier, keptTier, visit } from "../tier";
import { createWatchdog } from "../watchdog";
import { beatsOf, indexOf, PROJECTS, viewOf, worldOf } from "./beats";
import { createReelStage, reelAt } from "./reel";

/* A project's own page (render.ts), over the lap's car. How far it is scrolled is where in its beats it is (beats.ts):
   from that come the camera, the car's light and place, the recording and the words. Without motion, WebGL2 or this
   script it is the same page, read from top to bottom. */

export type ProjectDebug = {
  /** Where the page is and where it is going, in beats, and how many there are. */
  u: number;
  target: number;
  beats: number;
  frames: number;
  scene: "loading" | "ready";
  /** Goes straight there. */
  to(u: number): void;
  reel(): { shown: boolean; forward: number };
  camera(): Pose;
  pins(): { name: string; x: number; y: number }[];
};
declare global {
  interface Window {
    __project?: ProjectDebug;
  }
}

const html = document.documentElement;
const id = document.querySelector<HTMLElement>("[data-project-page]")!.dataset.projectPage!;

// Back to where the reader was, if they came from this site's lap or its basic page.
const cameFromThere = () => {
  const from = document.referrer && new URL(document.referrer);
  if (!from || from.origin !== location.origin || history.length < 2) return false;
  return ["", "index.html", "basic.html"].includes(from.pathname.slice(new URL("./", location.href).pathname.length));
};
const ways = document.querySelectorAll<HTMLAnchorElement>("[data-back]");
for (const a of ways)
  a.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || !cameFromThere()) return;
    e.preventDefault();
    history.back();
  });
// Escape goes back too, as from anything opened; in a text field, it only leaves that.
addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  const field = (e.target as Element | null)?.closest?.<HTMLElement>("input, textarea, select, [contenteditable]:not([contenteditable=false])");
  if (field) return field.blur();
  ways[0]?.click();
});
if (document.querySelector("[data-checker]")) void import("../../mount-checker").then((m) => m.mountCheckerWhenReady());

/** The page as it is written, from top to bottom. */
function rest() {
  delete html.dataset.moving;
  delete html.dataset.live;
  delete html.dataset.scene;
}
if (html.dataset.moving !== undefined) {
  delete html.dataset.moving;
  boot();
}

function boot() {
  const flags = parseFlags(location.search);
  let tier = chooseTier(flags, { coarse: matchMedia("(pointer: coarse)").matches, minDim: Math.min(innerWidth, innerHeight) }, keptTier(visit()));
  if (flags.clean) html.classList.add("clean");
  const canvas = document.getElementById("gl") as HTMLCanvasElement;
  let fx = fxFor(tier, flags.fx);
  let stage: Stage;
  try {
    stage = createStage(canvas, tier, fx);
  } catch {
    rest();
    return;
  }
  const world = buildWorld(tier, stage.renderer, stage.scene);
  stage.scene.add(world.group);
  stage.before = world.before;
  stage.resized = world.resize;
  stage.resize();
  new ResizeObserver(() => stage.resize()).observe(canvas);
  mountCursor();
  // The next project's car goes to its page, as its name does.
  bindPicks(document, false);

  const track = document.getElementById("track")!;
  const beats = beatsOf(id);
  const project = PROJECTS[indexOf(id)];
  const els = [...track.querySelectorAll<HTMLElement>("[data-beat]")];
  let arrived: false | "near" | "far" = false;
  const panels = createPanels(track, (elsewhere) => (arrived = elsewhere ? "far" : "near"));
  const pages = createPages(panels.leaves);
  const links = [...document.querySelectorAll<HTMLElement>("[data-part-link]")];
  const parts = links.map((a) => {
    const mine = beats.flatMap((b, i) => (b.part === a.dataset.partLink ? [i] : []));
    return [mine[0], mine[mine.length - 1] + 1] as const;
  });

  // Where each beat begins on the page, and where the last one ends.
  let tops: number[] = [];
  const measure = () => {
    tops = els.map((e) => e.getBoundingClientRect().top + scrollY);
    tops.push(Math.max(tops[tops.length - 1] + 1, html.scrollHeight - innerHeight));
  };
  measure();
  const beatAt = (y: number) => {
    let i = els.length - 1;
    while (i > 0 && y < tops[i]) i--;
    return i + Math.min(1, Math.max(0, (y - tops[i]) / (tops[i + 1] - tops[i])));
  };
  const scrollOf = (u: number) => {
    const i = Math.min(els.length - 1, Math.max(0, Math.floor(u)));
    return tops[i] + (u - i) * (tops[i + 1] - tops[i]);
  };

  const at = new Progress();
  let jumped = true;
  let cut = true;
  const settle = () => {
    at.target = beatAt(scrollY);
    at.snap();
    jumped = true;
  };
  settle();
  let touched = false;
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(type, () => (touched = true), { once: true, passive: true });
  if (document.readyState !== "complete")
    addEventListener("load", () => {
      // The browser may put a reader who comes back where they were.
      measure();
      if (!touched) settle();
    }, { once: true });
  let height = track.offsetHeight;
  addEventListener("resize", () => {
    const keep = at.target;
    measure();
    if (Math.abs(track.offsetHeight - height) > 1) {
      height = track.offsetHeight;
      scrollTo({ top: scrollOf(keep), behavior: "instant" });
    }
    stage.stale = true;
  });
  new ResizeObserver(() => {
    measure();
    height = track.offsetHeight;
  }).observe(track);

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const sway = new Spring2();
  const swing = new Swing();
  const liquid = createLiquid();
  const follow = createFollower();
  const scatter = createScatter();
  const pointer = followPointer(() => !calm.matches && liquid.splash());
  const warp = createWarp();
  let warpStrength = 0;

  let queue: Queue | undefined;
  let firstFrame!: () => void;
  let partsIn!: () => void;
  let settledIn = false;
  const loader = mountLoader(document, { progress: () => queue?.progress().first ?? 0, settled: new Promise((r) => (partsIn = r)), firstFrame: new Promise((r) => (firstFrame = r)) });
  const sound = mountSound(document, { load: () => import("../sound/sound"), songs: { lap: SONG }, ask: loader.gone });

  const base = import.meta.env.BASE_URL;
  const reel = createReelStage(id, base);
  let screens: Screens | undefined;
  let passesIn = false;
  const loadLater = async () => {
    const { loadPart } = await import("../loading/load");
    const start = chapterAt(worldOf(id, 0).t).index;
    const end = chapterAt(worldOf(id, beats.length).t).index;
    const redraw = () => (stage.stale = true);
    queue = createQueue({
      parts: lapParts({ tier, sizes: readSizes(document) }).filter((p) => p.chapters.includes(start) || p.chapters.includes(end)),
      start,
      load: (part, bytes) => {
        const seen = new Map<string, number>();
        return loadPart(part, { renderer: stage.renderer, world, base, compile: stage.compile, redraw }, (url, e) => {
          bytes(e.loaded - (seen.get(url) ?? 0));
          seen.set(url, e.loaded);
        }).catch((e: unknown) => {
          console.warn(`The page couldn't load the ${part.id}, so it goes on without it.`, e);
          return false;
        });
      },
      onSettle: redraw,
    });
    void queue.first.then(() => {
      settledIn = true;
      partsIn();
    });
    void Promise.race([queue.first, new Promise((r) => setTimeout(r, REST_WAIT_MS))]).then(() => {
      passesIn = true;
      reel.load();
      void loadPasses(stage, fx, tier);
      void import("../set/screens")
        .then(({ createScreens }) => {
          screens = createScreens(world.group, tier, base, project.stop);
          stage.stale = true;
        })
        .catch((e: unknown) => console.warn("The screen didn't load, so it stays dark.", e));
      void import("../set/places")
        .then(({ buildPlaces }) => world.places(buildPlaces(isLight(tier)), stage.compile))
        .then(() => void (stage.stale = true))
        .catch((e: unknown) => console.warn("The project's place didn't load, so the car stands in the dark.", e));
    });
  };
  canvas.addEventListener("webglcontextrestored", () => {
    world.refresh();
    stage.stale = true;
  });

  // Frames too slow for the device lower the quality, as on the lap.
  let gate = frameGate(tier);
  let watchdog: ReturnType<typeof createWatchdog> | undefined;
  if (!flags.q && !flags.force3d) void loader.ready.then(() => setTimeout(() => (watchdog = createWatchdog(tier)), 2000));
  let dropping = false;
  let swapTier: (() => void) | undefined;
  let movedAt = NaN;
  const watch = (now: number, moved: boolean) => {
    const since = moved ? now - movedAt : NaN;
    movedAt = moved ? now : NaN;
    if (!watchdog || dropping || Number.isNaN(since)) return;
    const verdict = watchdog.sample(since, refreshMs);
    if (verdict === "keep" || verdict === "offer") return;
    const next = verdict.drop;
    const nextFx = fxFor(next, flags.fx);
    keepTier(visit(), next);
    dropping = true;
    void stage.prepareTier(next, nextFx).then((change) => {
      swapTier = () => {
        change();
        tier = next;
        world.retier(next);
        fx = nextFx;
        gate = frameGate(next);
        dropping = false;
        if (passesIn) void loadPasses(stage, fx, tier);
      };
      stage.stale = true;
    });
  };

  const veil = document.createElement("div");
  veil.className = "between";
  veil.setAttribute("aria-hidden", "true");
  canvas.after(veil);
  let dark = NaN;

  let last = performance.now();
  let time = flags.time ?? 0;
  let refreshMs = 1000 / 60;
  let cpuMs = 0;
  let drew = false;
  let first = true;
  let shownProject = id;
  let drawnU = NaN;
  let pose = viewOf(id, at.value);
  const filled: number[] = [];
  let current = -1;
  const debug: ProjectDebug = {
    u: 0,
    target: 0,
    beats: beats.length,
    frames: 0,
    get scene() {
      return html.dataset.scene === "ready" ? ("ready" as const) : ("loading" as const);
    },
    to(u) {
      measure();
      scrollTo({ top: scrollOf(u), behavior: "instant" });
      settle();
    },
    reel: () => reel.state,
    camera: () => pose,
    pins: () => pinState(),
  };
  window.__project = debug;

  function frame(now: number) {
    requestAnimationFrame(frame);
    const ms = now - last;
    const dt = ms / 1000;
    last = now;
    if (!flags.still) time += Math.min(Math.max(dt, 0), 0.25);
    if (drew) gate.cost(frameCost(cpuMs, ms, refreshMs));
    else if (ms > 0 && ms < 100) refreshMs += 0.1 * (ms - refreshMs);
    drew = false;

    const target = beatAt(scrollY);
    // A link to a part further on goes straight there, inside the warp, as the lap's do.
    const far = Math.abs(target - at.target) > 1.6 || arrived === "far";
    at.target = target;
    if (!first && !jumped && (far || arrived)) {
      at.snap();
      if (far) {
        jumped = true;
        warp.kick();
      }
    }
    arrived = false;
    at.step(dt);
    const u = at.value;
    debug.u = u;
    debug.target = target;
    sway.step(pointer.x, pointer.y, dt);
    if (!flags.still) swing.step(pointer.x, pointer.y, dt);
    scatter.step(flags.still ? null : (pointer.finger ?? pointer.at), innerWidth / innerHeight, dt);
    const wet = stage.post.passes.includes("liquid");
    if (wet) liquid.step(follow(flags.still || calm.matches ? null : pointer.at, dt), innerWidth / innerHeight, dt);

    const { t, project: showing } = worldOf(id, u);
    if (showing !== shownProject) {
      shownProject = showing;
      cut = true;
      html.dataset.at = PROJECTS[indexOf(showing)].stop;
      html.dataset.project = showing;
    }
    const scroll = scrollOf(u);
    panels.update(scroll, false);
    pages.step(scroll / innerHeight, flags.still ? 0 : sway.x, flags.still ? 0 : sway.y, jumped || first ? 0 : dt);
    parts.forEach(([a, b], i) => {
      const f = Math.round(Math.min(1, Math.max(0, (u - a) / (b - a))) * 100) / 100;
      if (f !== filled[i]) links[i].style.setProperty("--driven", String((filled[i] = f)));
    });
    const here = u >= beats.length ? parts.length - 1 : parts.findIndex(([a, b]) => u >= a && u < b);
    if (here !== current) {
      current = here;
      links.forEach((a, i) => (i === current ? a.setAttribute("aria-current", "step") : a.removeAttribute("aria-current")));
    }
    sound.update({ t, velocity: at.velocity / 27, chapter: chapterAt(t).index, launch: world.launch, since: world.landing.since });
    if (screens?.update(t)) stage.stale = true;
    warpStrength = fx.includes("warp") ? warp.step(t, 0, dt, jumped || first) : 0;
    if (jumped) {
      jumped = false;
      cut = true;
      stage.stale = true;
    }
    pose = viewOf(id, u);

    // The car leaves for the next project's place while the picture is black.
    const off = Math.abs(u - (beats.length - 1));
    const covered = Math.max(reelAt(id, u).black, Math.min(1, Math.max(0, 1.35 - off / 0.16)));
    if (covered !== dark) veil.style.opacity = String((dark = covered));

    const raised = lift(dt);
    const moved = u !== drawnU || jumped;
    const busy = moved || stage.stale || warpStrength > 0 || world.landing.busy || world.bounces || world.pushed || raised?.moving || scatter.alive || (wet && liquid.alive) || (!flags.still && swing.busy(pointer.x, pointer.y));
    const want = busy ? "motion" : flags.still || !settledIn ? undefined : document.hasFocus() ? "ambient" : "away";
    const hidden = covered === 1 && !first;
    if (!stage.lost && !document.hidden && want && !hidden && gate(now, want)) {
      swapTier?.();
      swapTier = undefined;
      world.set(t, flags.still ? time + 10 : time, pose.pos, { still: flags.still, scroll: t, there: settledIn && html.dataset.scene === "ready", cut, raised: raised?.parts, face: swing.face, shift: pose.shift, focus: pose.focus, pointer: { at: calm.matches ? null : (pointer.finger ?? pointer.at), by: stage.camera } });
      cut = false;
      const b = flags.still ? { x: 0, y: 0 } : breath(time);
      const began = performance.now();
      stage.render({ ...pose, centre: beats[Math.min(beats.length - 1, Math.floor(u))].side === "foot" ? 0.45 : 0 }, { x: sway.x + b.x, y: sway.y + b.y }, {
        grade: gradeFor(t, flags.grade),
        warp: warpStrength,
        rush: 0,
        focus: pose.focus,
        deep: pose.deep,
        seed: debug.frames++,
        time,
        liquid,
        cover: [0, 0, 0, 0],
        haze: world.haze,
        smoke: world.smoke,
      });
      updatePins(stage.camera, world, canvas);
      cpuMs = performance.now() - began;
      drew = true;
      watch(now, moved);
      drawnU = u;
      if (first) {
        first = false;
        html.dataset.lap = "running";
        firstFrame();
        void loadLater().catch((e: unknown) => console.warn("The page couldn't start loading its models.", e));
      }
    }
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    reel.update(u, wallAt(project.k < 0 ? (project.stop as "f1-simulator") : project.k, w / h).corners, stage.camera, [w, h]);
    if (!first) html.toggleAttribute("data-liquid", wet);
  }
  world.set(worldOf(id, at.value).t, time, pose.pos, { still: flags.still, scroll: worldOf(id, at.value).t });
  void stage.compileAll().then(() => requestAnimationFrame(frame));
}
