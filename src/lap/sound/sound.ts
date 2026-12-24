import { createEngine, loadAudioBuffer } from "@audiorective/core";
import { isLight, type Tier } from "../tier";
import type { Cue } from "./cues";
import { Master, Room } from "./master";
import { FILES, type SoundName } from "./files";
import { MOODS, type Mood } from "./mix";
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

/** Builds the lap's sound in `ctx` (already started in the visitor's gesture). `tape`: the player with Luvneet's
    song in it. If the song can't be had the lap goes on without music; the rest still sounds. */
export function createSound(ctx: AudioContext, tier: Tier, tape: HTMLAudioElement | null): Sound {
  const engine = createEngine(
    (c, { defineGraph }) => {
      const master = new Master(c);
      const room = new Room(c, isLight(tier) ? 1.2 : 2.4);
      const music = tape ? null : new Music(c, MOODS.grid);
      const song = tape ? new Song(ctx, tape, MOODS.grid.cutoff) : null;
      const score = (song ?? music)!;
      const v10 = new V10(c);
      const ambience = new Ambience(c);
      const sfx = new Sfx(c);
      const ui = new Ui(c);
      defineGraph(
        () => [
          [score, master],
          [score.send, room],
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
      return { master, room, music, song, score, v10, ambience, sfx, ui };
    },
    { context: ctx },
  );
  const { master, music, song, score, v10, ambience, sfx, ui } = engine;
  const counts: Record<string, number> = {};
  // Each recording as it arrives; one that doesn't leaves the sound made here in its place, or nothing.
  const { music: _streamed, ...rest } = FILES;
  for (const [name, url] of Object.entries(rest) as [SoundName, string][])
    void loadAudioBuffer(ctx, url)
      .then((b) => {
        if (name === "v10-idle" || name === "v10-low" || name === "v10-high") v10.load(name.slice(4) as "idle" | "low" | "high", b);
        else if (name === "garage") ambience.load(b);
        else sfx.load(name, b);
      })
      .catch(() => {});
  // A browser may still not let the song start by itself: then the visitor's next gestures try, until one does.
  let playing = false;
  const again = () => void play();
  const listen = (on: boolean) => {
    for (const e of ["pointerup", "touchend", "click", "keydown"]) document[on ? "addEventListener" : "removeEventListener"](e, again, true);
  };
  async function play() {
    if (!song || !playing) return;
    const plays = await song.start();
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
      sfx.hush();
    },
    mood: (m) => music?.mood(m),
    cutoff: (hz) => score.setCutoff(hz),
    hat: (level) => void (music && (music.pulse.params.hat.value = level)),
    hush: (cue) => sfx.hush(cue),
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
