import { lap, pit, roles } from "../content";

/** One stop on the lap: the grid, the three sectors, the pit lane, the paddock and the finish. */
export type StopId = (typeof lap.stops)[number]["id"];

/** The panels each stop shows, one at a time (how long each: LENGTHS): for a tool, its name with the
    whole car, what it does with the part of the car that does the same, and its limits; the first two for each
    project in the pit lane; and a role each. */
export const BEATS: Record<StopId, number> = {
  grid: 1,
  "f1-simulator": 3,
  "lap-delta": 3,
  "vehicle-counter": 3,
  "pit-lane": 2 * pit.length,
  // The roles, how the work is done, and the skills.
  paddock: roles.length + 2,
  contact: 1,
};

/** A project's panel, in viewport heights of scrolling. */
export const PANEL = 1.4;

const each = (stop: StopId, length: number) => Array.from({ length: BEATS[stop] }, () => length);
/** How long each stop's panels last, in viewport heights of scrolling: about a turn of the wheel each for the
    tools, whose camera moves on in its own time (swings.ts), and more for the roles; the drive to the next takes some of it (look/passage.ts). */
const LENGTHS: Record<StopId, number[]> = {
  grid: [2.4],
  "f1-simulator": each("f1-simulator", PANEL),
  "lap-delta": each("lap-delta", PANEL),
  "vehicle-counter": each("vehicle-counter", PANEL),
  // Quicker: a name is read at a glance, and what its project does soon after. The first name waits for the car to
  // come down, and the last project gives way to it as it goes.
  "pit-lane": pit.flatMap((_, k) => [k === 0 ? 1.2 : 0.7, k === pit.length - 1 ? 1.4 : 1]),
  // Long enough for the skills to be read before the car comes together again.
  paddock: each("paddock", 1.75),
  contact: [2.5],
};
const sum = (lengths: number[]) => +lengths.reduce((a, b) => a + b, 0).toFixed(6);

/** Where panel `beat` of a stop starts, in screens from the stop's line; with a fraction, a place that far through the panel. */
export function panelFrom(stop: StopId, beat: number): number {
  const lengths = LENGTHS[stop];
  const k = Math.min(lengths.length - 1, Math.floor(beat));
  return sum(lengths.slice(0, k)) + (beat - k) * lengths[k];
}
/** How long each stop lasts, in viewport heights of scrolling. Its section is this tall, so the text and the camera stay together. */
export const SPANS = Object.fromEntries((Object.keys(LENGTHS) as StopId[]).map((id) => [id, sum(LENGTHS[id])])) as Record<StopId, number>;
/** The same place as panelFrom's, as the stop's local progress (0 to 1). */
export const beatAt = (stop: StopId, beat: number) => panelFrom(stop, beat) / SPANS[stop];

/** Whether panel `beat` of a stop is a project's name, over the whole car. */
export const isName = (stop: StopId, beat: number) => (stop === "pit-lane" ? beat % 2 === 0 : beat === 0 && ["f1-simulator", "lap-delta", "vehicle-counter"].includes(stop));

const ids: StopId[] = lap.stops.map((s) => s.id);
const starts = ids.map((_, i) => ids.slice(0, i).reduce((a, id) => a + SPANS[id], 0));

/** The whole track, in viewport heights. */
export const TOTAL_SPAN = ids.reduce((a, id) => a + SPANS[id], 0);

/** The scroll range: the track minus the one screen that is always in view. */
const RANGE = TOTAL_SPAN - 1;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Where stop i begins, in lap progress from 0 to 1. */
export const chapterStart = (i: number) => starts[i] / RANGE;
const chapterEnd = (i: number) => (i >= ids.length - 1 ? 1 : chapterStart(i + 1));

/** Lap progress at a point `local` (0 to 1) of the way through stop i. */
export const globalT = (i: number, local: number) => chapterStart(i) + clamp01(local) * (chapterEnd(i) - chapterStart(i));

/** Which stop a lap progress falls in, and how far through it. */
export function chapterAt(t: number): { index: number; local: number } {
  const p = clamp01(t);
  let index = 0;
  for (let i = 1; i < ids.length; i++) if (chapterStart(i) <= p) index = i;
  const start = chapterStart(index);
  return { index, local: clamp01((p - start) / (chapterEnd(index) - start)) };
}

/** How many screens of scroll lap progress t is past stop i's start (before it: less than 0). */
export const screensAt = (t: number, i: number) => t * RANGE - starts[i];

/** Lap progress for a scroll position, with `vh` the height of one viewport in pixels. */
export const tFromScroll = (scrollY: number, vh: number) => clamp01(scrollY / (RANGE * vh));

/** Where the stops' sections really are on the page, in pixels: each one's top, and the foot of the
    scroll (the page height less one screen). Measured from layout, so a section that has grown past its
    span (large text, a narrow screen) still starts its chapter exactly where its text begins. */
export type Bounds = { tops: number[]; end: number };

/** Lap progress for a scroll position: piecewise linear between the stops' tops, and 1 at the foot. */
export function tFromBounds(scrollY: number, b: Bounds): number {
  if (scrollY <= 0) return 0;
  if (scrollY >= b.end - 0.5) return 1;
  const i = chapterFromScroll(scrollY, b, 0);
  const from = b.tops[i];
  const to = i < b.tops.length - 1 ? b.tops[i + 1] : b.end;
  return to > from ? globalT(i, (scrollY - from) / (to - from)) : chapterStart(i);
}

/** The scroll position for a lap progress: the inverse of tFromBounds. */
export function scrollFromT(t: number, b: Bounds): number {
  const { index, local } = chapterAt(t);
  if (t >= 1) return b.end;
  const from = b.tops[index];
  const to = index < b.tops.length - 1 ? b.tops[index + 1] : b.end;
  return from + local * (to - from);
}

/** Which stop is on screen at a scroll position. `slack` forgives sub-pixel rounding at a stop's top,
    so a link that lands on a section's first line names that section. */
export function chapterFromScroll(scrollY: number, b: Bounds, slack = 1): number {
  let index = 0;
  for (let i = 1; i < b.tops.length; i++) if (b.tops[i] <= scrollY + slack) index = i;
  return index;
}
