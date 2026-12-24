import { createEngine, loadAudioBuffer } from "@audiorective/core";
import { isLight, type Tier } from "../tier";
import type { Cue } from "./cues";
import { Master, Room } from "./master";
import { FILES, type SoundName } from "./files";
import { MOODS, type Mood, paddockCutoff } from "./mix";
import { Music } from "./music";
import { Ambience, Song, V10 } from "./recorded";
import { Sfx, Ui } from "./sfx";

export { createDirector, type Director } from "./director";

/* The lap's sound, loaded only once the visitor chooses it (spec 5.1): this chunk is the only place any
   audio code lives. Everything audible is a method on an AudioProcessor (the audiorective skill); the
   lap's frame loop reaches it through the director and the switch. */

export type Sound = {
  /** Starts the pulse and fades the master up. */
  start(): void;
  /** Fades the master down and stops the pulse. */
  stop(): void;
  /** Takes on a chapter's mood: its chord and its pulse's level. */
  mood(m: Mood): void;
  /** Moves the music's filter towards `hz`. */
  cutoff(hz: number): void;
  /** The pulse's hat, 0–1 (it ticks as the scroll speeds up). */
  hat(level: number): void;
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
  /** It is Luvneet's song that plays, not the music made here. */
  readonly song: boolean;
  /** A quiet interface sound. */
  ui(kind: "click" | "open" | "close"): void;
  /** RMS and peak of what is leaving for the speakers. */
  meter(): { level: number; peak: number };
  /** One-shot sounds still playing. */
  readonly voices: number;
  /** Every moment and interface sound played this visit, by name (interface sounds as ui-click, ui-open,
      ui-close). A moment held back by its gap isn't counted. */
  readonly counts: Readonly<Record<string, number>>;
  /** The pad's chord (MIDI notes); none when the song plays. */
  readonly chord: number[];
  /** The music's filter cutoff as it plays now (Hz). */
  readonly cutoffHz: number;
};

/** The players with Luvneet's songs in them: the lap's, and the paddock's, which needs the first to give way. */
export type Tapes = { lap: HTMLAudioElement; paddock?: HTMLAudioElement };

/** Builds the lap's sound in `ctx` (already started in the visitor's gesture). `tapes`: Luvneet's songs, if any. If the song can't be had the lap goes on without music; the rest still sounds. */
export function createSound(ctx: AudioContext, tier: Tier, tapes: Tapes | null): Sound {
  const engine = createEngine(
    (c, { defineGraph }) => {
      const master = new Master(c);
      const room = new Room(c, isLight(tier) ? 1.2 : 2.4);
      const music = tapes ? null : new Music(c, MOODS.grid);
      const song = tapes ? new Song(ctx, tapes.lap, MOODS.grid.cutoff) : null;
      const paddock = tapes?.paddock ? new Song(ctx, tapes.paddock, paddockCutoff(MOODS.grid.cutoff), false) : null;
      const score = (song ?? music)!;
      const v10 = new V10(c);
      const ambience = new Ambience(c);
      const sfx = new Sfx(c);
      const ui = new Ui(c);
      defineGraph(
        () => [
          [score, master],
          [score.send, room],
          ...(paddock ? ([[paddock, master], [paddock.send, room]] as [AudioNode | Song, Master | Room][]) : []),
          [v10, master],
          [ambience, master],
          [sfx, master],
          [sfx.send, room],
          [ui, master],
          [room, master],
          [master, c.destination],
        ],
        { compensate: false },
      );
      return { master, room, music, song, paddock, score, v10, ambience, sfx, ui };
    },
    { context: ctx },
  );
  const { master, music, song, paddock, score, v10, ambience, sfx, ui } = engine;
  const counts: Record<string, number> = {};
  // Each recording as it arrives; one that doesn't leaves the sound made here in its place, or nothing.
  const { music: _streamed, "music-paddock": _too, ...rest } = FILES;
  for (const [name, url] of Object.entries(rest) as [SoundName, string][])
    void loadAudioBuffer(ctx, url)
      .then((b) => {
        if (name === "v10-idle" || name === "v10-low" || name === "v10-high") v10.load(name.slice(4) as "idle" | "low" | "high", b);
        else if (name === "garage") ambience.load(b);
        else sfx.load(name, b);
      })
      .catch(() => {});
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
      music?.start();
      playing = true;
      void play();
      master.fade(true);
    },
    stop() {
      master.fade(false);
      music?.stop();
      playing = false;
      listen(false);
      song?.stop();
      paddock?.stop();
      sfx.hush();
    },
    mood: (m) => music?.mood(m),
    cutoff(hz) {
      score.setCutoff(hz);
      paddock?.setCutoff(paddockCutoff(hz));
    },
    paddock(there) {
      if (!song || !paddock || there === inPaddock) return;
      inPaddock = there;
      void Promise.all([song.hear(!there), paddock.hear(there)]).then((plays) => plays.includes(false) && listen(playing));
    },
    get track() {
      return song ? (inPaddock ? "paddock" : "lap") : null;
    },
    hat: (level) => void (music && (music.pulse.params.hat.value = level)),
    hush: (cue) => sfx.hush(cue),
    fade: (cue, level) => sfx.fade(cue, level),
    engine: (revs, there) => v10.set(revs, there),
    ambience: (amount) => ambience.set(amount),
    song: !!song,
    play(cue, strength, index) {
      if (sfx.play(cue, strength, index)) count(cue);
    },
    ui(kind) {
      ui[kind]();
      count(`ui-${kind}`);
    },
    meter: () => master.meter(),
    get voices() {
      return sfx.voices;
    },
    counts,
    get chord() {
      return music?.pad.notes ?? [];
    },
    get cutoffHz() {
      return score.params.cutoff.read();
    },
  };
}
