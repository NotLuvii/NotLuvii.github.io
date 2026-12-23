import { chapterAt, screensAt, type StopId } from "../chapters";
import { lap } from "../../content";

/* How one section becomes the next: the car drives there. It pulls away from one set, passes under a gantry
   on the chapter line, where the colour changes, and brakes into the next. The car stays at the middle of the
   world and the road runs under it, so a set is somewhere along that road. All of it follows the scroll, so
   it plays as slowly or as fast as the visitor goes, either way, and neither set is ever swapped in sight. */

const ids = lap.stops.map((s) => s.id) as StopId[];

/** How far the drive reaches either side of a chapter line, in screens of scroll. */
export const REACH = 0.7;
/** The road between two sets, in metres. The gantry stands halfway. */
export const APART = 64;
/** The readout's figure at full speed, km/h. */
export const TOP = 312;

export type Passage = {
  /** The car's speed, 0–1: how much light streams past it. */
  flood: number;
  /** 1 pulling away hardest, -1 braking hardest. */
  push: number;
  /** How far the colour has changed from the old section's to the new one's: a half on the line. */
  turn: number;
  from: StopId;
  to: StopId;
  /** The sets within reach, and where along the road each is from the car. */
  sets: { id: StopId; z: number }[];
  /** Where the gantry is from the car, while it drives. */
  gate?: number;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
/** The share of the road driven, `u` of the way through the drive. */
const driven = (u: number) => u * u * u * (u * (6 * u - 15) + 10);

/** The chapter line nearest lap progress t, and how far past it t is, in screens. */
function nearest(t: number): { line: number; x: number } {
  const { index } = chapterAt(t);
  let [line, x] = [-1, Infinity];
  for (const i of [index, index + 1]) {
    if (i < 1 || i >= ids.length) continue;
    const d = screensAt(t, i);
    if (Math.abs(d) < Math.abs(x)) [line, x] = [i, d];
  }
  return { line, x };
}

/** The drive at lap progress t. */
export function passageAt(t: number): Passage {
  const { index } = chapterAt(t);
  const { line, x } = nearest(t);
  if (line < 0 || Math.abs(x) >= REACH) return { flood: 0, push: 0, turn: 0, from: ids[index], to: ids[index], sets: [{ id: ids[index], z: 0 }] };
  const u = (x / REACH + 1) / 2;
  const gone = APART * driven(u);
  const [from, to] = [ids[line - 1], ids[line]];
  return {
    flood: 16 * u * u * (1 - u) * (1 - u),
    push: (32 / 3.08) * u * (1 - u) * (1 - 2 * u),
    turn: smooth(clamp01((x + 0.24) / 0.48)),
    from,
    to,
    sets: [
      { id: from, z: -gone },
      { id: to, z: APART - gone },
    ],
    gate: APART / 2 - gone,
  };
}

/** How far the car has the frame to itself, 0–1: while it drives, there are no words. */
export const alone = (p: Pick<Passage, "flood">) => smooth(clamp01(p.flood / 0.75));

/** The road driven since the grid at lap progress t, in metres. */
export function runAt(t: number): number {
  const { index } = chapterAt(t);
  const { line, x } = nearest(t);
  if (line < 0 || Math.abs(x) >= REACH) return APART * index;
  return APART * (line - 1 + driven((x / REACH + 1) / 2));
}
