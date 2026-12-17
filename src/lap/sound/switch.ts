import type { Tier } from "../tier";
import { readChoice, writeChoice, type Choice } from "./choice";
import type { Director, Sound } from "./sound";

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
  update(s: { t: number; velocity: number; chapter: number }): void;
  readonly debug: SoundDebug;
};

type SoundModule = typeof import("./sound");

const storage = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** The events a browser counts as the visitor's own gesture, which is when it lets sound start. */
const GESTURES = ["pointerdown", "pointerup", "keydown", "touchend"] as const;
/** How long the master takes to fade out before the context is suspended, ms. */
const FADE_MS = 300;

/** The header's sound toggle and the grid's card asking whether to start with sound (spec 5.1). Sound is
    off until the visitor turns it on; their choice is kept on the device. The AudioContext is made and
    resumed inside the visitor's gesture (Safari and Chrome start it nowhere else); the audio code itself
    loads only then, or ahead of time for a visitor who chose sound before. */
export function mountSound(doc: Document, opts: { tier: Tier; load: () => Promise<SoundModule> }): SoundSwitch {
  const debug: SoundDebug = { choice: "unset", state: "none", contexts: 0, pads: 0, cutoff: 0, chord: [], cues: {}, level: 0, peak: 0, peakMax: 0, voices: 0 };
  const toggle = doc.querySelector<HTMLButtonElement>("[data-sound]");
  const card = doc.querySelector<HTMLElement>("[data-entry]");
  const store = storage();

  let ctx: AudioContext | null = null;
  let sound: Sound | null = null;
  let director: Director | null = null;
  // Set at each start or resume: the director begins again from wherever the lap is then.
  let fresh = false;
  // Where the lap was at its last frame (it draws no frames at rest with ?still, or before it loads).
  let seen = { t: 0, velocity: 0 };
  let module: Promise<SoundModule> | null = null;
  // The visitor's latest wish; every press bumps `seq`, so only the last one acts.
  let want = false;
  let seq = 0;
  let failed = false;

  const pressed = (on: boolean) => toggle?.setAttribute("aria-pressed", String(on));
  const fetchModule = () => (module ??= opts.load().catch((e: unknown) => ((module = null), Promise.reject(e))));
  // Within the gesture: make the context once and ask it to run, before anything is awaited.
  const wake = () => {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: "balanced" });
      debug.contexts++;
      ctx.addEventListener("statechange", refresh);
      // The readings run on their own clock, not the lap's frames, which stop at rest with ?still.
      setInterval(read, 100);
    }
    void ctx.resume().catch(() => {});
  };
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

  async function apply() {
    const mine = ++seq;
    if (want) {
      failed = false;
      refresh();
      try {
        const m = await fetchModule();
        if (!ctx) return;
        if (!sound) {
          sound = m.createSound(ctx, opts.tier);
          director = m.createDirector(sound, doc.querySelectorAll("li[data-garage]").length);
          debug.pads++;
        }
      } catch {
        // The audio couldn't load (offline, a deploy mid-visit): back to muted, the page carries on.
        if (mine !== seq) return;
        failed = true;
        want = false;
        pressed(false);
        refresh();
        return;
      }
      if (mine !== seq || !want) return;
      if (ctx.state !== "running" && doc.visibilityState !== "hidden") await ctx.resume().catch(() => {});
      sound.start();
      fresh = true;
      // Take on the lap's mood now, not at its next frame (which may be a while at rest).
      direct(seen);
    } else if (sound && ctx) {
      sound.stop();
      const c = ctx;
      setTimeout(() => {
        if (mine === seq && !want) void c.suspend().catch(() => {});
      }, FADE_MS);
    }
    refresh();
  }

  let asking = false;
  const hideCard = () => {
    if (!card || !asking) return;
    asking = false;
    card.dataset.leaving = "";
    // The fade is the site's one easing curve; then the card leaves the tab order.
    setTimeout(() => {
      card.hidden = true;
      delete card.dataset.leaving;
    }, 300);
  };
  const choose = (c: Choice) => {
    debug.choice = c;
    writeChoice(store, c);
    pressed(c === "on");
    hideCard();
    want = c === "on";
    if (want) wake();
    void apply();
  };

  const stored = readChoice(store);
  if (stored) {
    debug.choice = stored;
    pressed(stored === "on");
  } else if (card) {
    asking = true;
    card.hidden = false;
  }
  if (stored === "on") {
    // A visitor who chose sound before: it starts at their first click, tap or key (the browser allows
    // no sooner), with the audio code fetched meanwhile.
    want = true;
    const first = () => {
      for (const t of GESTURES) doc.removeEventListener(t, first, true);
      if (!want || ctx) return;
      wake();
      void apply();
    };
    for (const t of GESTURES) doc.addEventListener(t, first, true);
    requestAnimationFrame(() => void fetchModule().catch(() => {}));
  }
  // The interface's sounds, while sound plays: a tick for the header's controls, the map's links, the
  // buttons and the garage pins; a chirp as a sheet opens and as it closes.
  const playing = () => (want && ctx?.state === "running" ? sound : null);
  doc.addEventListener(
    "click",
    (e) => {
      if ((e.target as Element | null)?.closest?.(".hud a, .hud button, .map a, .pill, .pin")) playing()?.ui("click");
    },
    true,
  );
  doc.addEventListener("sheet:open", () => playing()?.ui("open"), true);
  doc.addEventListener("close", (e) => (e.target instanceof HTMLDialogElement ? playing()?.ui("close") : undefined), true);
  card?.addEventListener("click", (e) => {
    const c = (e.target as Element).closest<HTMLElement>("[data-enter]")?.dataset.enter;
    if (c === "on" || c === "off") choose(c);
  });
  toggle?.addEventListener("click", () => choose(toggle.getAttribute("aria-pressed") === "true" ? "off" : "on"));
  // A hidden tab goes quiet; it plays again when it comes back, if sound is still on.
  doc.addEventListener("visibilitychange", () => {
    if (!ctx || !sound) return;
    if (doc.visibilityState === "hidden") void ctx.suspend().catch(() => {});
    else if (want) {
      fresh = true;
      void ctx.resume().catch(() => {});
    }
  });

  function direct(s: { t: number; velocity: number }) {
    if (!director || !want || ctx?.state !== "running") return;
    if (fresh) {
      director.begin(s.t);
      fresh = false;
    }
    director.update(s);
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
      debug.voices = sound.voices;
    }
    if (sound) debug.cues = { ...sound.counts };
  }

  return {
    update({ t, velocity, chapter }) {
      // Past the grid without choosing: the card goes, unremembered, and the next visit asks again.
      if (asking && chapter >= 1) hideCard();
      seen = { t, velocity };
      direct(seen);
    },
    debug,
  };
}
