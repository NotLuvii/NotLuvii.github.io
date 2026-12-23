import { createEngine } from "@audiorective/core";
import { isLight, type Tier } from "../tier";
import type { Cue } from "./cues";
import { Master, Room } from "./master";
import { MOODS, type Mood } from "./mix";
import { Music } from "./music";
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
  play(cue: Cue, strength?: number): void;
  /** A quiet interface sound. */
  ui(kind: "click" | "open" | "close"): void;
  /** RMS and peak of what is leaving for the speakers. */
  meter(): { level: number; peak: number };
  /** One-shot sounds still playing. */
  readonly voices: number;
  /** Every moment and interface sound played this visit, by name (interface sounds as ui-click, ui-open,
      ui-close). A moment held back by its gap isn't counted. */
  readonly counts: Readonly<Record<string, number>>;
  /** The pad's chord (MIDI notes). */
  readonly chord: number[];
  /** The music's filter cutoff as it plays now (Hz). */
  readonly cutoffHz: number;
};

/** Builds the lap's sound in `ctx` (already started in the visitor's gesture). */
export function createSound(ctx: AudioContext, tier: Tier): Sound {
  const engine = createEngine(
    (c, { defineGraph }) => {
      const master = new Master(c);
      const room = new Room(c, isLight(tier) ? 1.2 : 2.4);
      const music = new Music(c, MOODS.grid);
      const sfx = new Sfx(c);
      const ui = new Ui(c);
      defineGraph(
        () => [
          [music, master],
          [music.send, room],
          [sfx, master],
          [sfx.send, room],
          [ui, master],
          [room, master],
          [master, c.destination],
        ],
        { compensate: false },
      );
      return { master, room, music, sfx, ui };
    },
    { context: ctx },
  );
  const { master, music, sfx, ui } = engine;
  const counts: Record<string, number> = {};
  const count = (name: string) => (counts[name] = (counts[name] ?? 0) + 1);
  return {
    start() {
      music.start();
      master.fade(true);
    },
    stop() {
      master.fade(false);
      music.stop();
    },
    mood: (m) => music.mood(m),
    cutoff: (hz) => music.setCutoff(hz),
    hat: (level) => (music.pulse.params.hat.value = level),
    play(cue, strength) {
      if (sfx.play(cue, strength)) count(cue);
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
      return music.pad.notes;
    },
    get cutoffHz() {
      return music.params.cutoff.read();
    },
  };
}
