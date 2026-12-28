import { createEngine, loadAudioBuffer } from "@audiorective/core";
import type { Cue } from "./cues";
import { Master } from "./master";
import { FILES, type SoundName } from "./files";
import { CUTOFFS, paddockCutoff } from "./mix";
import { Ambience, Song, V10 } from "./recorded";
import { Sfx, type Tap } from "./sfx";

export { createDirector, type Director } from "./director";

/* The lap's sound, loaded only once the visitor chooses it (spec 5.1): this chunk is the only place any
   audio code lives. It plays files, and makes no sound of its own. Everything audible is a method on an AudioProcessor (the audiorective skill); the
   lap's frame loop reaches it through the director and the switch. */

export type Sound = {
  /** Starts the song and fades the master up. */
  start(): void;
  /** Fades the master down and stops the song. */
  stop(): void;
  /** Moves the music's filter towards `hz`. */
  cutoff(hz: number): void;
  /** Sounds one of the lap's moments. */
  play(cue: Cue, strength?: number, index?: number): void;
  /** Fades out one of the lap's moments that is still sounding. */
  hush(cue: Cue): void;
  /** Turns one that is still sounding down to `level`, 0–1. */
  fade(cue: Cue, level: number): void;
  /** Whether the lap is in the paddock, which has a song of its own if there is one. */
  paddock(there: boolean): void;
  /** Which of the songs is heard. */
  readonly track: "lap" | "paddock" | null;
  /** The engine: its revs (0–1), and whether the car is there. */
  engine(revs: number, there: boolean): void;
  /** How much of the garage is heard, 0–1. */
  ambience(amount: number): void;
  /** A quiet interface sound. */
  ui(kind: Tap): void;
  /** RMS and peak of what is leaving for the speakers. */
  meter(): { level: number; peak: number };
  /** One-shot sounds still playing. */
  readonly voices: number;
  /** Every moment and interface sound played this visit, by name (interface sounds as ui-click, ui-open,
      ui-close). A moment held back by its gap, or whose file hasn't come, isn't counted. */
  readonly counts: Readonly<Record<string, number>>;
  /** Every file has come, or can't. */
  readonly ready: boolean;
  /** The music's filter cutoff as it plays now (Hz). */
  readonly cutoffHz: number;
};

/** The players with the songs in them: the lap's, and the paddock's, which needs the first to give way. */
export type Tapes = { lap: HTMLAudioElement; paddock?: HTMLAudioElement };

/** Builds the lap's sound in `ctx` (already started in the visitor's gesture). `tapes`: the songs. If the song can't be had the lap goes on without music; the rest still sounds. */
export function createSound(ctx: AudioContext, tapes: Tapes | null): Sound {
  const recorded = !!FILES["music-paddock"];
  const engine = createEngine(
    (c, { defineGraph }) => {
      const master = new Master(c);
      const song = tapes ? new Song(ctx, tapes.lap, CUTOFFS.grid) : null;
      const paddock = tapes?.paddock ? new Song(ctx, tapes.paddock, paddockCutoff(CUTOFFS.grid, recorded), false) : null;
      const v10 = new V10(c);
      const ambience = new Ambience(c);
      const sfx = new Sfx(c);
      defineGraph(
        () => [
          ...(song ? ([[song, master]] as [Song, Master][]) : []),
          ...(paddock ? ([[paddock, master]] as [Song, Master][]) : []),
          [v10, master],
          [ambience, master],
          [sfx, master],
          [master, c.destination],
        ],
        { compensate: false },
      );
      return { master, song, paddock, v10, ambience, sfx };
    },
    { context: ctx },
  );
  const { master, song, paddock, v10, ambience, sfx } = engine;
  const counts: Record<string, number> = {};
  // Each file as it arrives; a recording that doesn't leaves the site's own sound in its place. The songs are streamed.
  const { music: _streamed, "music-paddock": _too, "site-music": _three, "site-music-paddock": _four, ...rest } = FILES;
  let waiting = Object.keys(rest).length;
  for (const [name, url] of Object.entries(rest) as [SoundName, string][])
    void loadAudioBuffer(ctx, url)
      .then((b) => {
        if (name === "v10-idle" || name === "v10-low" || name === "v10-high") v10.load(name.slice(4) as "idle" | "low" | "high", b);
        else if (name === "garage") ambience.load(b);
        else sfx.load(name, b);
      })
      .catch(() => {})
      .finally(() => waiting--);
  let inPaddock = false;
  // A browser may still not let a song start by itself: then the visitor's next gestures try, until one does.
  let playing = false;
  const again = () => void play();
  const listen = (on: boolean) => {
    for (const e of ["pointerup", "touchend", "click", "keydown"]) document[on ? "addEventListener" : "removeEventListener"](e, again, true);
  };
  async function play() {
    if (!song || !playing) return;
    const plays = (await Promise.all([song.start(), paddock?.start()])).every((p) => p !== false);
    listen(!plays && playing);
  }
  const count = (name: string) => (counts[name] = (counts[name] ?? 0) + 1);
  return {
    start() {
      playing = true;
      void play();
      master.fade(true);
    },
    stop() {
      master.fade(false);
      playing = false;
      listen(false);
      song?.stop();
      paddock?.stop();
      sfx.hush();
    },
    cutoff(hz) {
      song?.setCutoff(hz);
      paddock?.setCutoff(paddockCutoff(hz, recorded));
    },
    paddock(there) {
      if (!song || !paddock || there === inPaddock) return;
      inPaddock = there;
      void Promise.all([song.hear(!there), paddock.hear(there)]).then((plays) => plays.includes(false) && listen(playing));
    },
    get track() {
      return song ? (inPaddock ? "paddock" : "lap") : null;
    },
    hush: (cue) => sfx.hush(cue),
    fade: (cue, level) => sfx.fade(cue, level),
    engine: (revs, there) => v10.set(revs, there),
    ambience: (amount) => ambience.set(amount),
    play(cue, strength, index) {
      if (sfx.play(cue, strength, index)) count(cue);
    },
    ui(kind) {
      if (sfx.tap(kind)) count(`ui-${kind}`);
    },
    meter: () => master.meter(),
    get voices() {
      return sfx.voices;
    },
    counts,
    get ready() {
      return waiting === 0;
    },
    get cutoffHz() {
      return song?.params.cutoff.read() ?? 0;
    },
  };
}
