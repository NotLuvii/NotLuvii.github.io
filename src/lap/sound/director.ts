import { WARP } from "../look/warp";
import { cutoffAt, moodAt, type Mood } from "./mix";
import type { Sound } from "./sound";

/** Drives the sound from where the lap is: the chapter's chord and pulse, the filter the chapter sets and
    the scroll speed opens, and the pulse's hat as the scroll speeds up. */
export type Director = {
  /** Called every frame while the sound plays. */
  update(s: { t: number; velocity: number }): void;
  /** Sets where the director starts from (after a start or a resume), so it never sounds the ground it
      didn't cover. */
  begin(t: number): void;
};

/** How far the pulse's level may drift before the music is told again. */
const PULSE_STEP = 0.02;

export function createDirector(sound: Sound, _projects: number): Director {
  let sent: Mood | null = null;
  return {
    begin(_t) {
      sent = null;
    },
    update({ t, velocity }) {
      const m = moodAt(t);
      if (!sent || m.chord !== sent.chord || Math.abs(m.pulse - sent.pulse) > PULSE_STEP) {
        sound.mood(m);
        sent = m;
      }
      sound.cutoff(cutoffAt(t, velocity));
      sound.hat(Math.min(1, Math.abs(velocity) / WARP.fullSpeed));
    },
  };
}
