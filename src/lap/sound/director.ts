import { chapterAt } from "../chapters";
import { isCut, WARP } from "../look/warp";
import { catchCue, cuesBetween, finishCues } from "./cues";
import { ambienceAt } from "./engine-mix";
import { songCutoffAt, STOP_IDS } from "./mix";
import { projectAt } from "../projects";
import type { Sound } from "./sound";

/** Drives the sound from where the lap is: the song's filter, which the chapter sets and the scroll speed opens, the
    engine, the garage, and the lap's moments as they are passed. */
export type Director = {
  /** Called every frame while the sound plays. */
  update(s: { t: number; velocity: number; launch: { lit: number; gone: number; black: number } }): void;
  /** Sets where the director starts from (after a start or a resume), so it never sounds the ground it
      didn't cover. */
  begin(t: number): void;
};

export function createDirector(sound: Sound): Director {
  let last = 0;
  // As if the car had gone: what the finish shows as the sound begins isn't sounded.
  const GONE = { lit: 5, gone: 1, black: 1 };
  let was = GONE;
  return {
    begin(t) {
      last = t;
      was = GONE;
    },
    update({ t, velocity, launch }) {
      sound.cutoff(songCutoffAt(t, velocity));
      const speed = Math.min(1, Math.abs(velocity) / WARP.fullSpeed);
      sound.engine(speed, launch.gone === 0);
      sound.ambience(ambienceAt(t));
      sound.paddock(STOP_IDS[chapterAt(t).index] === "paddock");
      // A sector line crossed is as loud as the crossing was fast; a cut, at full strength.
      const cut = isCut(last, t);
      for (const cue of cuesBetween(last, t)) sound.play(cue, cue === "sector" && !cut ? speed : 1, projectAt(chapterAt(t).local));
      for (const cue of finishCues(was, launch)) sound.play(cue);
      // The car is back, or on its way back: its launch is undone.
      if (launch.gone < was.gone) sound.hush("launch");
      // And as the picture goes to black after it, so does its sound.
      else if (launch.black !== was.black) sound.fade("launch", 1 - launch.black);
      for (const cue of catchCue(last, t)) sound.play(cue);
      was = launch;
      last = t;
    },
  };
}
