import { lap, roles } from "../content";
import { BEATS, globalT, SPANS, type StopId } from "./chapters";
import { createPath, type Keyframe, type Pose, type Vec3 } from "./keyframes";

/* The camera: one shot, round one car. Every chapter is composed about the part of the car it is about
   (set/choreography.ts). In the sectors the car stays where it landed: each starts with the whole of it, then the
   camera swings round it to the part, close up (swings.ts), and goes into the car to come out in the next. Where
   the car drives, the camera goes along with it, low before its nose or chasing its tail, with the car in the
   middle of the frame (look/passage.ts). */

/** A shot within a stop: `at` its place in the stop (0–1). `swing`: the camera doesn't follow the scroll there from
    the one before: it swings to it as the scroll arrives. */
type Shot = Omit<Keyframe, "at"> & { at: number; swing?: true };
const stops: StopId[] = lap.stops.map((s) => s.id);
/** The middle of panel i of n: where its shot settles. */
const beat = (i: number, n: number) => (i + 0.5) / n;

/** A place round the car: `turn` degrees from its nose (towards its left, +x), `far` metres off, `high`. */
const round = (turn: number, far: number, high: number): Vec3 => [far * Math.sin((turn * Math.PI) / 180), high, far * Math.cos((turn * Math.PI) / 180)];

/** Where each project's camera stands and looks, about the car: a different part of it comes out in front each
    time, and its screen stands beyond (set/build.ts puts it there). */
export const PIT: { pos: Vec3; look: Vec3; fov: number; shift: number; focus: number }[] = [
  { pos: [-0.3, 1.2, 6.2], look: [0.15, 1.0, 1.6], fov: 36, shift: -1, focus: 7.5 },
  { pos: [2.4, 1.2, 5.2], look: [-0.1, 0.98, 1.4], fov: 37, shift: 1, focus: 7 },
  { pos: [4.0, 1.25, -3.2], look: [0.1, 1.0, -2.05], fov: 38, shift: -1, focus: 5.6 },
];

/** The same place, `by` degrees further round the car. */
const turned = ([x, y, z]: Vec3, by: number): Vec3 => round((Math.atan2(x, z) * 180) / Math.PI + by, Math.hypot(x, z), y);

/** The finish's still frame: low, before the front wheel, the whole car in the right of it and the lamps over it. */
const LAUNCH_SHOT: Omit<Shot, "at"> = { pos: [-4.4, 0.6, 7.4], look: [-0.1, 1.2, 0], fov: 35, shift: 1, roll: 0.5, focus: 7 };

/** A place in a sector, in screens past its line; and where each of its panels starts. */
const sector = (screens: number) => screens / SPANS["f1-simulator"];
const STEP = [0, 1, 2].map((b) => b / BEATS["f1-simulator"]);
/** Where the camera is on the line between two sectors: down the cockpit, before the pedals; and in the inlet of a
    side pod. Nothing but dark is to be seen from either (tests/lap-swings.test.ts). */
const FOOTWELL: Omit<Shot, "at"> = { pos: [0, 0.5, 0.6], look: [0, 0.36, 1.5], fov: 46, shift: 0, focus: 0.6 };
const INLET: Omit<Shot, "at"> = { pos: [0.44, 0.38, 0.42], look: [0.42, 0.36, -0.8], fov: 44, shift: 0, focus: 0.6 };

const n = BEATS.paddock;
/** Each stop's shots. One stop's film ends where the next one's starts. */
const shots: Record<StopId, Shot[]> = {
  grid: [
    { at: 0, pos: [1.35, 0.4, 5.9], look: [0.05, 0.9, -0.6], fov: 34, shift: 1, roll: -1.5, focus: 3.6 },
    { at: 0.42, pos: [1.0, 0.44, 5.5], look: [0.02, 0.88, -0.4], fov: 34, shift: 1, roll: -1, focus: 3.2 },
    { at: 0.75, pos: [-0.1, 0.75, 5.5], look: [0, 0.7, 0.4], fov: 38, shift: 0.3 },
  ],
  // The three tools. Each: the whole car, large, over its name; its part, close up, with the recording beyond it;
  // and the part from its other side, for its limits. Their places in screens of scroll.
  "f1-simulator": [
    { at: 0, pos: round(-20, 6.8, 0.7), look: [0, 0.5, 0.2], fov: 48, shift: 0 },
    { at: sector(0.6), pos: round(-52, 5.9, 1.15), look: [0, 0.02, 0.05], fov: 36, shift: 0 },
    { at: sector(1.35), pos: round(-66, 5.6, 1.0), look: [0, 0.02, 0.05], fov: 36, shift: 0 },
    // The driver's own view: over the wheel, to the race ahead.
    { at: STEP[1], swing: true, pos: [0, 1.14, -0.5], look: [0, 0.92, 1.2], fov: 54, shift: 1, focus: 3.2 },
    { at: sector(2.75), pos: [0, 1.06, -0.36], look: [0, 0.84, 1.3], fov: 54, shift: 1, focus: 3.2 },
    { at: STEP[2], swing: true, pos: [-0.85, 1.7, 0.2], look: [0, 0.52, 0.3], fov: 40, shift: 1, focus: 1.4 },
    { at: sector(3.5), pos: [-0.62, 1.62, 0.02], look: [0, 0.5, 0.36], fov: 40, shift: 1, focus: 1.3 },
    // Into the cockpit, and down it.
    { at: sector(3.9), pos: [-0.04, 0.95, 0.06], look: [0, 0.4, 0.8], fov: 46, shift: 0, focus: 0.7 },
  ],
  "lap-delta": [
    { at: 0, ...FOOTWELL },
    { at: sector(0.24), pos: [-0.1, 1.05, -0.1], look: [0, 0.4, 0.7], fov: 46, shift: 0, focus: 1 },
    { at: sector(0.62), pos: round(-128, 5.3, 1.35), look: [0, 0.0, -0.05], fov: 37, shift: 0 },
    { at: sector(1.35), pos: round(-112, 5.1, 1.15), look: [0, 0.0, -0.05], fov: 37, shift: 0 },
    // The front wheel, off its hub, and the two laps beyond it.
    { at: STEP[1], swing: true, pos: [2.75, 0.6, 3.15], look: [1.35, 0.62, 1.85], fov: 37, shift: -1, focus: 2.6 },
    { at: sector(2.75), pos: [3.0, 0.62, 2.8], look: [1.35, 0.62, 1.8], fov: 37, shift: -1, focus: 2.6 },
    // The bare hub, its brake still hot.
    { at: STEP[2], swing: true, pos: [2.05, 0.58, 0.95], look: [0.78, 0.36, 1.5], fov: 38, shift: -1, focus: 1.4 },
    { at: sector(3.4), pos: [1.95, 0.6, 0.8], look: [0.76, 0.36, 1.48], fov: 38, shift: -1, focus: 1.4 },
    // Into the side pod's inlet.
    { at: sector(3.96), pos: [0.66, 0.46, 1.02], look: [0.44, 0.38, 0], fov: 44, shift: 0, focus: 0.7 },
  ],
  "vehicle-counter": [
    { at: 0, ...INLET },
    { at: sector(0.26), pos: [0.78, 0.5, 1.1], look: [0.4, 0.38, 0], fov: 44, shift: 0, focus: 1 },
    { at: sector(0.62), pos: round(66, 6.1, 1.2), look: [0, 0.0, 0.05], fov: 37, shift: 0 },
    { at: sector(1.35), pos: round(82, 5.9, 1.35), look: [0, 0.0, 0.05], fov: 37, shift: 0 },
    // The camera on the car, over the driver's head, and the road it would watch.
    { at: STEP[1], swing: true, pos: [-1.0, 1.02, 1.05], look: [0, 1.02, -0.22], fov: 40, shift: 1, focus: 2.4 },
    { at: sector(2.75), pos: [-0.8, 1.06, 1.2], look: [0, 1.02, -0.22], fov: 40, shift: 1, focus: 2.4 },
    { at: STEP[2], swing: true, pos: [0.85, 1.22, 0.75], look: [0, 0.96, -0.28], fov: 38, shift: 1, focus: 1.35 },
    { at: sector(3.5), pos: [1.05, 1.24, 0.6], look: [0, 0.96, -0.28], fov: 38, shift: 1, focus: 1.35 },
  ],
  "pit-lane": [
    { at: 0, pos: [-1.1, 0.55, 6.7], look: [0, 0.5, 0.2], fov: 50, shift: 0 },
    // Each project's shot is settled while its panel is read, the words' side with it, and changes between two.
    ...PIT.flatMap((p, i) => {
      const seen = [
        { ...p, at: beat(i, PIT.length) - 0.31 / PIT.length },
        { ...p, at: beat(i, PIT.length) + 0.31 / PIT.length, pos: turned(p.pos, 5 * Math.sign(p.pos[0])) },
      ];
      // Round the side of the car to its tail.
      return i === PIT.length - 1 ? [{ at: beat(i - 0.5, PIT.length), pos: [4.9, 1.4, 1.2] as Vec3, look: [0, 0.9, -0.1] as Vec3, fov: 38, shift: 0 }, ...seen] : seen;
    }),
  ],
  paddock: [
    // Behind it now, chasing it into the white.
    { at: 0, pos: [1.5, 1.2, -6.7], look: [0, 0.5, -0.2], fov: 50, shift: 0 },
    // A role each, walking round the car as it comes apart; then the degree, and how it is done. The words keep
    // to one side and the car whole in the other: in a white room nothing dark sets them off from it
    // (tests/lap-clear.test.ts).
    { at: beat(-0.14, n), pos: [2.8, 1.3, -6.4], look: [0, 0.6, -0.3], fov: 38, shift: 1 },
    { at: beat(0.25, n), pos: [5.5, 1.55, -5.7], look: [0, 0.62, -0.2], fov: 37, shift: 1 },
    { at: beat(1, n), pos: [8.4, 2.0, -0.6], look: [0, 0.65, 0.1], fov: 38, shift: 1 },
    { at: beat(roles.length - 1, n), pos: [6.8, 3.0, 7.6], look: [0, 0.8, 0.1], fov: 42, shift: 1 },
    { at: beat(roles.length, n), pos: [2.1, 2.7, 9.0], look: [0, 0.6, 0.2], fov: 41, shift: 1 },
    { at: beat(roles.length + 1, n), pos: [-1.6, 2.1, 9.4], look: [0, 0.28, 0.2], fov: 38, shift: 1 },
    { at: beat(roles.length + 1.4, n), pos: [-2.9, 2.4, 9.2], look: [0, 0.28, 0.2], fov: 39, shift: 1 },
    // Then the whole car open in the middle, the skills on its parts.
    { at: beat(roles.length + 1.82, n), pos: [-7.1, 4.0, 4.9], look: [0.1, 0.42, 0.56], fov: 43, shift: 0 },
    { at: beat(roles.length + 2, n), pos: [-7.2, 4.1, 4.6], look: [0.1, 0.4, 0.6], fov: 43, shift: 0 },
  ],
  // The camera arrives as the car stops under the lights, and does not move again: the car leaves it.
  contact: [
    { at: 0, pos: [-4.4, 1.2, 5.6], look: [0, 0.5, 0], fov: 46, shift: 0 },
    { at: 0.34, ...LAUNCH_SHOT },
    { at: 1, ...LAUNCH_SHOT },
  ],
};

/** Every keyframe along the lap, its `at` as lap progress: ?s jumps to one, by its place in this list. */
export const KEYFRAMES: Keyframe[] = stops.flatMap((s, i) => shots[s].map((k) => ({ ...k, at: globalT(i, k.at) })));

/** The lines the camera swings at, in lap order: where each is, and the stop it is in. */
export const LINES: { at: number; stop: number }[] = stops.flatMap((s, i) => shots[s].filter((k) => k.swing).map((k) => ({ at: globalT(i, k.at), stop: i })));

/** Which stretch between two of those lines lap progress t is in. */
export const zoneAt = (t: number) => LINES.filter((l) => l.at <= t).length;

/** A path of its own for each stretch: within one, the camera follows the scroll. */
const paths = Array.from({ length: LINES.length + 1 }, (_, z) => createPath(KEYFRAMES.filter((k) => zoneAt(k.at) === z)));

/** The camera at lap progress t. */
export const PATH = (t: number): Pose => paths[zoneAt(t)](t);
