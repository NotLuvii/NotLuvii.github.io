import { chapterAt } from "../chapters";
import { isCut, WARP } from "../look/warp";
import { cuesBetween, finishCues, landingCue } from "./cues";
import { ambienceAt } from "./engine-mix";
import { cutoffAt, moodAt, songCutoffAt, STOP_IDS, type Mood } from "./mix";
import { projectAt } from "../projects";
import type { Sound } from "./sound";

/** Drives the sound from where the lap is: the chapter's chord and pulse, the filter the chapter sets and
    the scroll speed opens, and the pulse's hat as the scroll speeds up. */
export type Director = {
  /** Called every frame while the sound plays. */
  update(s: { t: number; velocity: number; launch: { lit: number; gone: number; black: number }; since: number }): void;
  /** Sets where the director starts from (after a start or a resume), so it never sounds the ground it
      didn't cover. */
  begin(t: number): void;
};

/** How far the pulse's level may drift before the music is told again. */
const PULSE_STEP = 0.02;

export function createDirector(sound: Sound, projects: number): Director {
  let sent: Mood | null = null;
  let last = 0;
  // As if the car had gone: what the finish shows as the sound begins isn't sounded.
  const GONE = { lit: 5, gone: 1, black: 1 };
  let was = GONE;
  let landed = NaN;
  return {
    begin(t) {
      last = t;
      sent = null;
      landed = 0;
      was = GONE;
      // Sound turned on at the grid: the start lights.
      if (chapterAt(t).index === 0) sound.play("lights");
    },
    update({ t, velocity, launch, since }) {
      const m = moodAt(t);
      if (!sent || m.chord !== sent.chord || Math.abs(m.pulse - sent.pulse) > PULSE_STEP) {
        sound.mood(m);
        sent = m;
      }
      sound.cutoff(sound.song ? songCutoffAt(t, velocity) : cutoffAt(t, velocity));
      const speed = Math.min(1, Math.abs(velocity) / WARP.fullSpeed);
      sound.hat(speed);
      sound.engine(speed, launch.gone === 0);
      sound.ambience(ambienceAt(t));
      sound.paddock(STOP_IDS[chapterAt(t).index] === "paddock");
      // A sector line crossed is as loud as the crossing was fast; a cut, at full strength.
      const cut = isCut(last, t);
      for (const cue of cuesBetween(last, t, projects)) sound.play(cue, cue === "sector" && !cut ? speed : 1, projectAt(chapterAt(t).local, projects));
      for (const cue of finishCues(was, launch)) sound.play(cue);
      // The car is back, or on its way back: its launch is undone.
      if (launch.gone < was.gone) sound.hush("launch");
      // And as the picture goes to black after it, so does its sound.
      else if (launch.black !== was.black) sound.fade("launch", 1 - launch.black);
      for (const cue of landingCue({ t: last, since: landed }, { t, since })) sound.play(cue);
      was = launch;
      landed = since;
      last = t;
    },
  };
}
