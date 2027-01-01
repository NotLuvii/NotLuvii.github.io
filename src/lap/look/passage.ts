import { chapterAt, screensAt, type StopId } from "../chapters";
import { lap } from "../../content";
import type { Catch } from "../set/bounce";

/* How one section becomes the next. The car stands on the ground at the start, in the pit lane and at the finish, and
   floats everywhere else, with nothing under it. Into the first sector and the paddock it drops: it falls through the dark, the lights
   going up past it in the next colour, and is caught there, and bounces (set/bounce.ts); what floor it stood on opens under it first. Through
   the three sectors it stays where its fall ended: the camera goes into it, and comes out of it in the next one's
   colour. Into the pit lane and out to the finish it goes on ahead, through a gate on the chapter line, where the
   colour changes. Half way round the lap, as it comes to the pit lane, it goes up over the camera, and comes down
   on the ground there; and on its way to the finish the road comes up to its wheels. The car stays at the middle of the world and the sets go by it. All of it follows the
   scroll, so it plays as slowly or as fast as the visitor goes, either way, and no set is ever swapped in sight. */

const ids = lap.stops.map((s) => s.id) as StopId[];

const DROPS = new Set<StopId>(["f1-simulator", "paddock"]);
const STAYS = new Set<StopId>(["lap-delta", "vehicle-counter"]);
/** Whether the car drops into a stop, or stays where it is while the stop changes round it; it drives into the others. */
export const isDrop = (to: StopId) => DROPS.has(to);
export const isStay = (to: StopId) => STAYS.has(to);
const isDrive = (to: StopId) => !isDrop(to) && !isStay(to);

const STANDS = new Set<StopId>(["grid", "pit-lane", "contact"]);
/** Whether the car floats at a stop, with no ground under it. */
export const isAfloat = (id: StopId) => !STANDS.has(id);
/** How far down the next ground is when it first shows, as the car leaves there, in metres. */
const RISE = 2.4;
/** Where it has stopped, in screens past its line. */
const HANGS = 0.5;
/** Where the ground starts to come up to it, once all is read there, and has its wheels: about the line it drives
    over next, so it touches down as it pulls away, running. */
const DOWN: [number, number] = [-0.87, -0.48];
/** How far up it is, 0–1, `x` screens past that line. */
const aloft = (x: number) => 1 - smooth(clamp01((x - DOWN[0]) / (DOWN[1] - DOWN[0])));

/** What is under the car when it is `up` (0–1) off the ground: none at first, then the next, rising to its wheels. */
const beneath = (up: number) => ({ ground: 1 - up, floor: up ? -RISE * up : 0, free: up, air: up });

/** How far a passage reaches either side of a chapter line, in screens of scroll. */
export const REACH = 0.7;
/** The road between two sets, in metres. The gantry stands halfway. */
export const APART = 64;
/** The readout's figure at full speed on the road, km/h. */
export const TOP = 312;
/** How far the car falls between two sets, in metres. */
export const DEPTH = 60;
/** Where it lets go, in screens past the chapter line. */
const GO = -0.5;
/** The leap over the camera, over the line into this stop: how high, in metres, and where, in screens past that line: its
    middle, and how far either side of it. */
export const LEAP = { to: "pit-lane" as StopId, high: 0.95, at: 0.05, half: 0.2 };

/** How far over its place the car is in its leap, and what is under it, `h` of the way through (-1 to 1). It eases up
    from where it floats: there is no road to jump off. The pit lane's ground comes up under it meanwhile, and it comes down
    on that as anything falls. */
function leaping(h: number) {
  const over = 1 - h * h;
  return {
    ...beneath(1 - smooth(clamp01((h + 0.85) / 1.35))),
    lift: LEAP.high * (h < 0 ? over * over : over),
    climb: h < 0 ? (-4 * h * over) / 1.54 : -h,
    free: 1 - smooth(clamp01((h + 1) / 1.5)),
    air: smooth(clamp01((1 - h) / 0.25)),
  };
}

/** How far the car gets ahead of the camera as it lets go, in metres. */
const LAG = 1.7;
/** What a fall of that depth reaches, km/h: √(2gh). */
const FALL_TOP = Math.sqrt(2 * 9.81 * DEPTH) * 3.6;

export type Passage = {
  /** The car's speed, 0–1: how much light streams past it. */
  flood: number;
  /** 1 pulling away hardest, -1 braking hardest. */
  push: number;
  /** How far the colour has changed from the old section's to the new one's: a half on the line. */
  turn: number;
  /** Whether it is a drop: the lights go up past the car, not along the road. */
  falls: boolean;
  /** How much of the light is on, 0–1: the paintwork's reflections change in the dark. */
  shade: number;
  from: StopId;
  to: StopId;
  /** The sets within reach, and where each is from the car: along the road, or above and below. */
  sets: { id: StopId; y: number; z: number }[];
  /** How much of a floor there is, 0–1; how wide a hole has opened in it under the car, and how far below the
      car it is, in metres (0 or less). */
  ground: number;
  hole: number;
  floor: number;
  /** How far the car is let go of, 0–1: it floats (set/hover.ts). */
  free: number;
  /** How far the car hangs in the air, 0–1: its wheels droop and it tips. */
  air: number;
  /** How far over its place the car is in its leap, in metres; and how fast it goes up (to 1) or comes down (to -1). */
  lift: number;
  climb: number;
  /** How far above its place the camera is, in metres: the car falls first, and the camera after it. */
  lag: number;
  /** How far into the car the camera has gone, 0–1, between two sectors: there are no words then either. */
  inside: number;
  /** Where the gantry is from the car, while it drives. */
  gate?: number;
  /** How solid the gantry is, 0–1: it comes out of the dark, and is lost in it again before the car stops. */
  solid: number;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
/** The share of the road driven, `u` of the way through the drive. */
const driven = (u: number) => u * u * u * (u * (6 * u - 15) + 10);

/** The share fallen, `v` of the way through the fall: it gathers speed until GAINS of the way, and loses it again from
    BRAKES on, late, as it is caught. */
const [GAINS, BRAKES] = [0.45, 0.62];
/** Where it is caught, in screens past the line. */
const CAUGHT = 0.28;
const fallen = (v: number) => {
  const part = (w: number) => w * w * w * (1 - w / 2);
  const end = 1 - BRAKES;
  const all = GAINS / 2 + (BRAKES - GAINS) + end / 2;
  if (v <= GAINS) return (GAINS * part(v / GAINS)) / all;
  return (GAINS / 2 + Math.min(v, BRAKES) - GAINS + (v > BRAKES ? end * (0.5 - part((1 - v) / end)) : 0)) / all;
};

/** How far off the gantry begins to go into the dark, and is gone: short of where it stands as the drive ends. */
const [CLEAR, LOST] = [13, 30];
/** The gantry's shadow, its half-length on the road in metres; and the dark in a fall, in screens. */
const [SHADOW, DARK] = [5, 0.16];
/** The same as the camera goes through the car, whose way is dark by itself. */
const DIMS = 0.09;
/** Where the camera is in the dark of the car, between two sectors, in screens past the line: nothing of the outside is
    seen from there but by the way out (set/through.ts). */
export const DUCT = { in: -0.15, out: 0.15 };
/** How far either side of its line the colour changes in the car, in screens. */
const TURNS = 0.1;
/** How much of the light is left in the darkest of it. */
const SHADE = 0.12;
const dark = (x: number) => 1 - (1 - SHADE) * Math.exp(-(x ** 2));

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

/** How far up the car is, 0–1, at a stop or on its way out of it to the next, `x` screens past that one's line: it stays up
    where the next has no ground either, and until its leap. */
const upAt = (id: StopId, next: StopId, x: () => number) => (!isAfloat(id) ? 0 : isAfloat(next) || next === LEAP.to ? 1 : aloft(x()));

/** The passage at lap progress t. */
export function passageAt(t: number): Passage {
  const { index } = chapterAt(t);
  const { line, x } = nearest(t);
  const still = { flood: 0, push: 0, turn: 0, shade: 1, ground: 1, hole: 0, floor: 0, free: 0, air: 0, lift: 0, climb: 0, lag: 0, inside: 0, solid: 0, falls: false };
  if (line < 0 || Math.abs(x) >= REACH) {
    const id = ids[index];
    const up = upAt(id, ids[index + 1], () => screensAt(t, index + 1));
    return { ...still, from: id, to: id, sets: [{ id, y: 0, z: 0 }], ...beneath(up) };
  }
  const [from, to] = [ids[line - 1], ids[line]];
  const turn = smooth(clamp01((x + 0.24) / 0.48));
  if (isStay(to)) {
    // All of it in the dark inside the car: the colour, and what stands round it.
    return {
      ...still,
      ...beneath(1),
      turn: smooth(clamp01((x + TURNS) / (2 * TURNS))),
      shade: dark(x / DIMS),
      inside: 1 - smooth(clamp01((Math.abs(x) - 0.1) / 0.35)),
      from,
      to,
      sets: [{ id: x < 0 ? from : to, y: 0, z: 0 }],
    };
  }
  if (isDrop(to)) {
    const v = clamp01((x - GO) / (HANGS - GO));
    const y = DEPTH * fallen(v);
    // What ground there is opens before the car lets go of it. One that floats there already only noses down.
    const stood = !isAfloat(from) && x < 0;
    const opens = smooth(clamp01((x + REACH) / (GO - 0.02 + REACH)));
    const starts = smooth(clamp01(v / 0.2));
    return {
      ...still,
      flood: smooth(clamp01(v / GAINS)) * smooth(clamp01((1 - v) / (1 - BRAKES))),
      turn,
      falls: true,
      shade: dark(x / DARK),
      from,
      to,
      sets: [
        { id: from, y, z: 0 },
        { id: to, y: y - DEPTH, z: 0 },
      ],
      ground: stood ? 1 - opens ** 3 : 0,
      hole: stood ? 16 * opens : 0,
      free: Math.max(smooth(clamp01((x - 0.05) / (HANGS - 0.05))), isAfloat(from) ? 1 - starts : 0),
      lag: LAG * starts * (1 - smooth(clamp01((v - 0.2) / 0.6))),
      air: isAfloat(from) ? 1 : starts,
    };
  }
  const u = (x / REACH + 1) / 2;
  const gone = APART * driven(u);
  const gate = APART / 2 - gone;
  const h = to === LEAP.to ? (x - LEAP.at) / LEAP.half : -1;
  return {
    ...still,
    ...(h <= -1 ? beneath(upAt(from, to, () => x)) : h < 1 ? leaping(h) : beneath(0)),
    flood: 16 * u * u * (1 - u) * (1 - u),
    push: (32 / 3.08) * u * (1 - u) * (1 - 2 * u),
    turn,
    shade: dark(gate / SHADOW),
    from,
    to,
    sets: [
      { id: from, y: 0, z: -gone },
      { id: to, y: 0, z: APART - gone },
    ],
    gate,
    solid: 1 - smooth(clamp01((Math.abs(gate) - CLEAR) / (LOST - CLEAR))),
  };
}

/** The speed the readout shows, km/h. */
export const kmh = (p: Passage) => (isDrop(p.to) ? FALL_TOP : TOP) * p.flood;

/** How far the car has the frame to itself, 0–1: while it drives or falls, or the camera is in it, there are no words. */
export const alone = (p: Pick<Passage, "flood" | "inside">) => Math.max(p.inside, smooth(clamp01(p.flood / 0.75)));

/** The drives and the drops before chapter line i. */
const before = (i: number, way: (to: StopId) => boolean) => ids.slice(1, i).filter(way).length;

/** The way gone since the grid at lap progress t, in metres. */
export function runAt(t: number): number {
  const { index } = chapterAt(t);
  const { line, x } = nearest(t);
  if (line < 0 || Math.abs(x) >= REACH || !isDrive(ids[line])) return APART * before(line === index + 1 ? line : index + 1, isDrive);
  return APART * (before(line, isDrive) + driven((x / REACH + 1) / 2));
}

/** Where on its circuit each floor is, in metres: the finish has its puddles in other places than the grid. It changes
    on a line where there is no floor. */
export const plotAt = (t: number) => 17.3 * before(chapterAt(t).index + 1, isDrop);

/** How far past its touchdown the car is, in screens, and at which chapter line: as it comes down from its leap, and as
    the road to the finish comes up to its wheels. */
export function touchAt(t: number): { line: number | undefined; x: number } {
  const { line, x } = nearest(t);
  const down = line > 0 && isAfloat(ids[line - 1]) && !isAfloat(ids[line]);
  return down ? { line, x: x - (ids[line] === LEAP.to ? LEAP.at + LEAP.half : DOWN[1]) } : { line: undefined, x };
}

/** How far past the place where it is caught in the air the car is, and how hard it is caught there. */
export function catchAt(t: number): Catch {
  const { line, x } = nearest(t);
  if (line > 0 && isDrop(ids[line])) return { line, x: x - CAUGHT, size: 1 };
  return { line: undefined, x, size: 0 };
}

/** How far lap progress t is past the chapter line nearest to it, in screens. */
export const pastLine = (t: number) => nearest(t).x;
