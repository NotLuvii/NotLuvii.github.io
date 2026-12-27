import type { Tier } from "../tier";
import { leavePlace, takePlace } from "./carry";
import { readChoice, writeChoice, type Choice } from "./choice";
import type { Director, Sound, Tapes } from "./sound";

/** What the sound is doing, for the debug object (`__lap.sound`). */
export type SoundDebug = {
  choice: Choice | "unset";
  state: "none" | "loading" | "running" | "suspended" | "failed";
  /** AudioContexts made this visit (one at most), and sets of music built in them (one at most). */
  contexts: number;
  pads: number;
  /** The music's filter cutoff as playing (Hz), and its chord (MIDI notes). */
  cutoff: number;
  chord: number[];
  /** Which of Luvneet's songs is heard, if they are there. */
  track: Sound["track"];
  /** Moments sounded this visit, by name. */
  cues: Record<string, number>;
  /** The master bus: RMS and peak of the last read, the largest peak since sound began. */
  level: number;
  peak: number;
  peakMax: number;
  /** One-shot sounds still playing. */
  voices: number;
};

export type SoundSwitch = {
  /** Called every frame with where the lap is: hides the card once the visitor leaves the grid, and
      keeps the debug readings current. */
  update(s: { t: number; velocity: number; chapter: number; launch: { lit: number; gone: number; black: number }; since: number }): void;
  readonly debug: SoundDebug;
};

type SoundModule = typeof import("./sound");

const storage = (of: "localStorage" | "sessionStorage" = "localStorage"): Storage | null => {
  try {
    return window[of];
  } catch {
    return null;
  }
};

/** The events that can carry the visitor's activation, the moment a browser lets sound start: a mouse
    press, the end of a touch (its start doesn't count), a key that isn't a modifier or Escape, and a
    click (a screen reader's activation sends nothing else). */
const GESTURES = ["pointerdown", "pointerup", "touchend", "keydown", "click"] as const;
const NOT_ACTIVATING = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Fn", "Escape"]);
/** How long the master takes to fade out before the context is suspended, ms. */
const FADE_MS = 300;

/** Whether this event is one the browser will let start sound. */
function activates(e: Event): boolean {
  if (e instanceof KeyboardEvent && NOT_ACTIVATING.has(e.key)) return false;
  if (e.type === "pointerdown" && (e as PointerEvent).pointerType !== "mouse") return false;
  const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  return ua ? ua.isActive : true;
}

/** The header's sound toggle and the grid's card asking whether to start with sound (spec 5.1). Sound is
    off until the visitor turns it on; their choice is kept on the device. The AudioContext is made and
    resumed inside the visitor's gesture (Safari and Chrome start it nowhere else); the audio code itself
    loads only then, or ahead of time for a visitor who chose sound before. Nothing in the sound can stop
    the lap: any fault turns sound off and says so. The startup screen asks every time; past it, or on a link into
    the lap, what was chosen before stands, and only a first visit is asked. The card waits for `ask` (the
    loader, whose place it takes). */
export function mountSound(doc: Document, opts: { tier: Tier; load: () => Promise<SoundModule>; songs?: { lap?: string; paddock?: string }; ask: Promise<void> }): SoundSwitch {
  const debug: SoundDebug = { choice: "unset", state: "none", contexts: 0, pads: 0, cutoff: 0, chord: [], track: null, cues: {}, level: 0, peak: 0, peakMax: 0, voices: 0 };
  const toggle = doc.querySelector<HTMLButtonElement>("[data-sound]");
  const card = doc.querySelector<HTMLElement>("[data-entry]");
  const store = storage();
  // Where the songs go on from, if they were playing on another of the site's pages (carry.ts).
  const visit = storage("sessionStorage");
  const place = takePlace(visit, Date.now());
  const madeAt = Date.now();

  let ctx: AudioContext | null = null;
  // The songs' players. iOS lets one play only once it has been loaded or started inside a gesture.
  let tapes: Tapes | null = null;
  const tape = (src: string, from = 0) => {
    const a = new Audio();
    a.preload = "auto";
    a.loop = true;
    a.src = src;
    a.load();
    // Before it has loaded, this is where it will start.
    if (from) a.currentTime = from;
    return a;
  };
  let sound: Sound | null = null;
  let director: Director | null = null;
  // Set at each start or resume: the director begins again from wherever the lap is then.
  let fresh = false;
  // Where the lap was at its last frame.
  let seen = { t: 0, velocity: 0, launch: { lit: 0, gone: 0, black: 0 }, since: NaN };
  let module: Promise<SoundModule> | null = null;
  // The visitor's latest wish; every press bumps `seq`, so only the last one acts.
  let want = false;
  let seq = 0;
  let failed = false;

  const pressed = (on: boolean) => toggle?.setAttribute("aria-pressed", String(on));
  const hidden = () => doc.visibilityState === "hidden";
  const fetchModule = () => (module ??= opts.load().catch((e: unknown) => ((module = null), Promise.reject(e))));
  /** Sound went wrong (no Web Audio here, the audio code didn't load, or it threw): back to muted and
      saying so, while the page carries on. */
  function fail() {
    failed = true;
    want = false;
    pressed(false);
    try {
      sound?.stop();
    } catch {
      // Already broken; the context is suspended below either way.
    }
    void ctx?.suspend().catch(() => {});
    refresh();
  }
  // Within the gesture: make the context once and ask it to run, before anything is awaited.
  const wake = (): boolean => {
    try {
      if (!ctx) {
        ctx = new AudioContext({ latencyHint: "balanced" });
        debug.contexts++;
        ctx.addEventListener("statechange", settle);
        const { lap, paddock } = opts.songs ?? {};
        // As long as it took to come to this, the song would have gone on.
        const late = place.straight ? (Date.now() - madeAt) / 1000 : 0;
        const from = (s?: number) => (s === undefined ? 0 : s + late);
        if (lap) tapes = { lap: tape(lap, from(place.songs.lap)), paddock: paddock ? tape(paddock, from(place.songs.paddock)) : undefined };
      }
      void ctx.resume().catch(() => {});
      return true;
    } catch {
      fail();
      return false;
    }
  };
  // A resume asked for earlier can land after the visitor turned sound off, or once the tab is hidden:
  // then it's put back to sleep.
  function settle() {
    if (ctx?.state === "running" && (!want || hidden())) void ctx.suspend().catch(() => {});
    refresh();
  }
  // The state is the context's own: "running" while it plays (a fade-out included), "suspended" once it
  // has stopped. Whenever it isn't running, nothing leaves for the speakers.
  function refresh() {
    if (failed) debug.state = "failed";
    else if (!ctx || !sound) debug.state = want && ctx ? "loading" : "none";
    else debug.state = ctx.state === "running" ? "running" : "suspended";
    if (debug.state !== "running") {
      debug.level = 0;
      debug.peak = 0;
    }
  }
  /** Starts what plays (it waits silently if the context hasn't been let run yet). */
  function begin() {
    sound!.start();
    fresh = true;
    // Take on the lap's mood now, not at its next frame.
    direct(seen);
  }

  async function apply() {
    const mine = ++seq;
    if (want) {
      failed = false;
      refresh();
      let m: SoundModule;
      try {
        m = await fetchModule();
      } catch {
        // The audio couldn't load (offline, a deploy mid-visit).
        if (mine === seq && want) fail();
        return;
      }
      // Only the latest press acts, and only while sound is still wanted.
      if (mine !== seq || !want || !ctx) return refresh();
      try {
        if (!sound) {
          sound = m.createSound(ctx, opts.tier, tapes);
          director = m.createDirector(sound);
          debug.pads++;
        }
        // A hidden tab stays quiet; it starts when the tab comes back.
        if (hidden()) void ctx.suspend().catch(() => {});
        else begin();
      } catch {
        fail();
        return;
      }
    } else {
      try {
        sound?.stop();
      } catch {
        // Nothing to fade; the context is suspended below.
      }
      const c = ctx;
      if (c)
        setTimeout(
          () => {
            if (mine === seq && !want) void c.suspend().catch(() => {});
          },
          sound ? FADE_MS : 0,
        );
    }
    refresh();
  }

  let asking = false;
  // The lap has been past the grid: the card has had its chance this visit.
  let left = false;
  // The startup screen is up: whatever was chosen before, it asks again.
  const stored = readChoice(store);
  let open = doc.documentElement.dataset.intro !== undefined;
  /** Past the startup screen without an answer: what was chosen before stands. */
  const keep = () => {
    if (!open) return;
    open = false;
    if (!stored) return;
    hideCard();
    want = stored === "on";
    pressed(want);
  };
  const hideCard = () => {
    if (!card || !asking) return;
    asking = false;
    card.dataset.leaving = "";
    // The fade is the site's one easing curve; then the card leaves the tab order, and a keyboard user
    // who chose on it lands on the toggle that now holds their choice.
    setTimeout(() => {
      const focused = card.contains(doc.activeElement);
      card.hidden = true;
      delete card.dataset.leaving;
      if (focused) toggle?.focus();
    }, 300);
  };
  const choose = (c: Choice) => {
    open = false;
    debug.choice = c;
    writeChoice(store, c);
    pressed(c === "on");
    hideCard();
    want = c === "on";
    if (want && !wake()) return;
    void apply();
  };

  if (stored) {
    debug.choice = stored;
    if (!open) pressed(stored === "on");
  }
  if (card && (open || !stored)) {
    void opts.ask.then(() => {
      // Chosen on the header's toggle meanwhile, or already past the grid: nothing to ask.
      if (left || (!open && debug.choice !== "unset")) return;
      asking = true;
      card.hidden = false;
    });
  }
  if (stored === "on") {
    // A visitor who chose sound before: it starts at their first click, tap or key (the browser allows
    // no sooner), with the audio code fetched meanwhile.
    want = !open;
    requestAnimationFrame(() => void fetchModule().catch(() => {}));
  }
  // Straight from another of the site's pages, where it was playing, it goes on: browsers let it, as the visitor
  // pressed something there. Where one doesn't, it waits for the next press, as any returning visitor's.
  if (want && place.straight && wake()) void apply();
  addEventListener("pagehide", () => {
    if (!ctx && !place.straight) return;
    // One left again before its sound came on passes on that it was playing.
    leavePlace(visit, tapes ? { lap: tapes.lap.currentTime, ...(tapes.paddock && { paddock: tapes.paddock.currentTime }) } : {}, Date.now(), want && (ctx?.state === "running" || place.straight));
  });
  // The browser may bring this page back as it was left: the song and the choice have gone on without it.
  addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    const now = takePlace(visit, Date.now()).songs;
    if (tapes && now.lap !== undefined) tapes.lap.currentTime = now.lap;
    if (tapes?.paddock && now.paddock !== undefined) tapes.paddock.currentTime = now.paddock;
    const c = readChoice(store);
    if (!c || c === debug.choice) return;
    debug.choice = c;
    want = c === "on";
    pressed(want);
    if (!want || wake()) void apply();
  });
  // Until sound plays, every gesture that could start it tries to (the first may not count: a touch's
  // start, a Shift). The card and the toggle decide for themselves.
  const onGesture = (e: Event) => {
    if (!want || failed || ctx?.state === "running" || hidden()) return;
    if ((e.target as Element | null)?.closest?.("[data-sound], [data-entry]")) return;
    if (!activates(e) || !wake()) return;
    if (!sound) void apply();
    else begin();
  };
  for (const t of GESTURES) doc.addEventListener(t, onGesture, true);
  // The interface's sounds, while sound plays: a tick for the header's controls, the map's links, the
  // buttons; a chirp as a sheet opens and as it closes.
  const ui = (kind: "click" | "open" | "close") => {
    if (!want || ctx?.state !== "running" || !sound) return;
    try {
      sound.ui(kind);
    } catch {
      fail();
    }
  };
  doc.addEventListener(
    "click",
    (e) => {
      if ((e.target as Element | null)?.closest?.(".hud a, .hud button, .map a, .pill")) ui("click");
    },
    true,
  );
  doc.addEventListener("sheet:open", () => ui("open"), true);
  doc.addEventListener("close", (e) => (e.target instanceof HTMLDialogElement ? ui("close") : undefined), true);
  card?.addEventListener("click", (e) => {
    const c = (e.target as Element).closest<HTMLElement>("[data-enter]")?.dataset.enter;
    if (c === "on" || c === "off") choose(c);
  });
  // The startup screen gone by another way than its buttons (the scroll bar, the focus moving into the page).
  if (open && stored)
    new MutationObserver((_, o) => {
      if (doc.documentElement.dataset.intro === "") return;
      o.disconnect();
      keep();
    }).observe(doc.documentElement, { attributeFilter: ["data-intro"] });
  toggle?.addEventListener("click", () => choose(toggle.getAttribute("aria-pressed") === "true" ? "off" : "on"));
  // A hidden tab goes quiet, its pulse's clock stopped; it plays again when it comes back, if sound is
  // still on.
  doc.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (hidden()) {
      try {
        sound?.stop();
      } catch {
        // Suspended below either way.
      }
      void ctx.suspend().catch(() => {});
    } else if (want && !failed) {
      void ctx.resume().catch(() => {});
      if (sound) begin();
    }
  });

  function direct(s: Parameters<Director["update"]>[0]) {
    if (!director || !want || ctx?.state !== "running") return;
    try {
      if (fresh) {
        director.begin(s.t);
        fresh = false;
      }
      director.update(s);
    } catch {
      fail();
    }
  }

  function read() {
    refresh();
    if (sound && debug.state === "running") {
      const { level, peak } = sound.meter();
      debug.level = level;
      debug.peak = peak;
      debug.peakMax = Math.max(debug.peakMax, peak);
      debug.cutoff = sound.cutoffHz;
      debug.chord = sound.chord;
      debug.track = sound.track;
      debug.voices = sound.voices;
    }
    if (sound) debug.cues = { ...sound.counts };
  }

  let readAt = 0;
  return {
    update({ t, velocity, chapter, launch, since }) {
      // Past the grid without choosing: the card goes, unremembered, and the next visit asks again.
      if (chapter >= 1) {
        left = true;
        keep();
        hideCard();
      }
      seen = { t, velocity, launch, since };
      direct(seen);
      // The debug readings, at most ten a second (the lap calls this every frame while the tab shows).
      const now = performance.now();
      if (sound && now - readAt >= 100) {
        readAt = now;
        read();
      }
    },
    debug,
  };
}
