import { lap } from "../../content";
import { chapterAt, type StopId } from "../chapters";
import { WARP } from "../look/warp";

/* The music's filter along the lap (spec 5.7). Pure numbers: no audio here, so Vitest checks them in Node. */

/** How open the low-pass filter the music plays through is at rest in each chapter, Hz, following the look: the vehicle
    counter is the most muffled, and the finish opens up. */
export const CUTOFFS: Record<StopId, number> = {
  grid: 900,
  "f1-simulator": 1500,
  "lap-delta": 800,
  "vehicle-counter": 550,
  "pit-lane": 1200,
  paddock: 2000,
  contact: 5000,
};

/** The stops, in lap order (for the cues). */
export const STOP_IDS: StopId[] = lap.stops.map((s) => s.id);

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

const smooth = (x: number) => x * x * (3 - 2 * x);

/** The two chapters either side of the nearest line, and how far the music has gone from one to the other: a
    half on the line, none at a chapter's middle. */
export function blendAt(t: number): { from: StopId; to: StopId; blend: number } {
  const { index, local } = chapterAt(t);
  const EPS = 1e-9;
  if (index < STOP_IDS.length - 1 && local > 0.5 + EPS) return { from: STOP_IDS[index], to: STOP_IDS[index + 1], blend: smooth(local - 0.5) };
  if (index > 0 && local < 0.5 - EPS) return { from: STOP_IDS[index - 1], to: STOP_IDS[index], blend: smooth(local + 0.5) };
  return { from: STOP_IDS[index], to: STOP_IDS[index], blend: 0 };
}

/** The filter at rest at lap progress t: its chapter's own at the middle, going over to the next one's evenly by ear. */
export function restAt(t: number): number {
  const { from, to, blend } = blendAt(t);
  return Math.exp(lerp(Math.log(CUTOFFS[from]), Math.log(CUTOFFS[to]), blend));
}

/** How far the scroll speed opens the filter: two octaves at the speed readout's top (360 km/h). */
export const speedLift = (velocity: number) => 2 ** (2 * Math.min(1, Math.abs(velocity) / WARP.fullSpeed));

/** The most the song is ever opened to, Hz: it is heard as from the next garage along, all the way round. */
export const SONG_TOP = 1400;
/** The song's filter: the chapter's, opened by speed half as far as it might be, and never past muffled. */
export const songCutoffAt = (t: number, velocity: number) => Math.min(SONG_TOP, restAt(t) * Math.sqrt(speedLift(velocity)));

/** The filter of the paddock's song, given the lap's. A recording is behind a wall still, but near enough for its tune
    and the voice to come through; the site's own is out in the open, as the car is there. */
export const paddockCutoff = (hz: number, recorded = true) => (recorded ? Math.min(800, hz) : 6000);
