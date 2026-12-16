import { lap } from "../content";

/** One stop on the lap: the grid, the three sectors, the pit lane, the paddock and the finish. */
export type StopId = (typeof lap.stops)[number]["id"];

/** How long each stop lasts, in viewport heights of scrolling. Its section is this tall, so the
    text and the camera stay together. Retuned with the camera path in Phase 2. */
export const SPANS: Record<StopId, number> = {
  grid: 3,
  "scam-detection": 5,
  "resume-analyzer": 4,
  "vehicle-counter": 4,
  "pit-lane": 5,
  paddock: 4,
  contact: 2,
};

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

/** Lap progress for a scroll position, with `vh` the height of one viewport in pixels. */
export const tFromScroll = (scrollY: number, vh: number) => clamp01(scrollY / (RANGE * vh));
