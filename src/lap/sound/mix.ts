import { lap } from "../../content";
import { chapterAt, type StopId } from "../chapters";
import { WARP } from "../look/warp";

/* The music's mood along the lap (spec 5.7): each chapter's chord, how open its low-pass filter is, and
   how loud its pulse. Pure numbers: no audio here, so Vitest checks them in Node. */

export type Mood = {
  /** The low-pass filter's cutoff at rest, Hz. */
  cutoff: number;
  /** The pad's four notes, MIDI note numbers. */
  chord: number[];
  /** The pulse's level, 0–1. */
  pulse: number;
};

/** One mood per stop, following the look: the vehicle counter is the most muffled, the
    finish opens up, and the lap resolves from A minor at the grid to A major at the finish. */
export const MOODS: Record<StopId, Mood> = {
  grid: { cutoff: 900, chord: [45, 52, 60, 64], pulse: 0.3 },
  "f1-simulator": { cutoff: 1500, chord: [41, 48, 57, 64], pulse: 0.6 },
  "lap-delta": { cutoff: 800, chord: [38, 45, 53, 60], pulse: 0.6 },
  "vehicle-counter": { cutoff: 550, chord: [36, 43, 52, 59], pulse: 0.7 },
  "pit-lane": { cutoff: 1200, chord: [43, 50, 59, 66], pulse: 0.4 },
  paddock: { cutoff: 2000, chord: [40, 47, 55, 62], pulse: 0.3 },
  contact: { cutoff: 5000, chord: [45, 52, 61, 64], pulse: 0.8 },
};

/** The stops, in lap order (for the cues). */
export const STOP_IDS: StopId[] = lap.stops.map((s) => s.id);

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

const smooth = (x: number) => x * x * (3 - 2 * x);

/** The two chapters either side of the nearest line, and how far the mood has gone from one to the other: a
    half on the line, none at a chapter's middle. */
export function blendAt(t: number): { from: StopId; to: StopId; blend: number } {
  const { index, local } = chapterAt(t);
  const EPS = 1e-9;
  if (index < STOP_IDS.length - 1 && local > 0.5 + EPS) return { from: STOP_IDS[index], to: STOP_IDS[index + 1], blend: smooth(local - 0.5) };
  if (index > 0 && local < 0.5 - EPS) return { from: STOP_IDS[index - 1], to: STOP_IDS[index], blend: smooth(local + 0.5) };
  return { from: STOP_IDS[index], to: STOP_IDS[index], blend: 0 };
}

/** The mood at lap progress t: its chapter's own at the middle, blended towards the next (the cutoff in log space, so it sweeps evenly by ear); the chord is the nearer
    chapter's. */
export function moodAt(t: number): Mood {
  const { from, to, blend } = blendAt(t);
  if (from === to || blend === 0) return MOODS[from];
  const a = MOODS[from];
  const b = MOODS[to];
  return {
    cutoff: Math.exp(lerp(Math.log(a.cutoff), Math.log(b.cutoff), blend)),
    chord: blend < 0.5 ? a.chord : b.chord,
    pulse: lerp(a.pulse, b.pulse, blend),
  };
}

/** How far the scroll speed opens the filter: two octaves at the speed readout's top (360 km/h). */
export const speedLift = (velocity: number) => 2 ** (2 * Math.min(1, Math.abs(velocity) / WARP.fullSpeed));

/** The filter's cutoff at lap progress t and scroll velocity, never above 12 kHz. */
export const cutoffAt = (t: number, velocity: number) => Math.min(12000, moodAt(t).cutoff * speedLift(velocity));

/** The most Luvneet's song is ever opened to, Hz: it is heard as from the next garage along, all the way round. */
export const SONG_TOP = 1400;
/** The song's filter: the chapter's, opened by speed half as far as the site's own music, and never past muffled. */
export const songCutoffAt = (t: number, velocity: number) => Math.min(SONG_TOP, moodAt(t).cutoff * Math.sqrt(speedLift(velocity)));

/** The filter of the paddock's song, given the lap's: it is further off, behind more walls, so there is little of it but
    its bass and the body of the voice. */
export const paddockCutoff = (hz: number) => Math.min(380, hz);

/** A MIDI note's frequency, Hz (A4 = 69 = 440 Hz). */
export const midiHz = (n: number) => 440 * 2 ** ((n - 69) / 12);
