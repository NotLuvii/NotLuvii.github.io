import { chapterAt, chapterStart, SPANS, type StopId } from "../chapters";
import { lap } from "../../content";

/* How one chapter becomes the next: the camera runs into a tunnel of light that floods the frame in the old
   chapter's hue, turns to the new one's, and opens onto the new set. It follows the scroll, so it plays as
   slowly or as fast as the visitor goes, either way, and the cut between two sets is never seen. */

const ids = lap.stops.map((s) => s.id) as StopId[];
const RANGE = ids.reduce((a, id) => a + SPANS[id], 0) - 1;

/** How far the light reaches either side of a chapter line, in screens of scroll. */
export const REACH = 0.42;
/** The share of that, about the line, where the light covers the whole frame. */
export const FULL = 0.22;

export type Passage = {
  /** 0 no light, 1 the whole frame. */
  flood: number;
  /** How far the light has turned from the old hue to the new one: 0–1, a half on the line. */
  turn: number;
  from: StopId;
  to: StopId;
};

const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** The light at lap progress t. */
export function passageAt(t: number): Passage {
  const { index } = chapterAt(t);
  let line = -1;
  let away = Infinity;
  for (const i of [index, index + 1]) {
    if (i < 1 || i >= ids.length) continue;
    const d = (t - chapterStart(i)) * RANGE;
    if (Math.abs(d) < Math.abs(away)) [line, away] = [i, d];
  }
  if (line < 0 || Math.abs(away) >= REACH) return { flood: 0, turn: 0, from: ids[index], to: ids[index] };
  const x = away / REACH;
  return { flood: smooth(clamp01((1 - Math.abs(x)) / (1 - FULL))), turn: smooth(clamp01((x + 0.6) / 1.2)), from: ids[line - 1], to: ids[line] };
}
