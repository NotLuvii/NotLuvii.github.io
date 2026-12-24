import { lap, roles } from "../content";
import { BEATS, globalT, type StopId } from "./chapters";
import { createPath, type Keyframe, type Pose, type Vec3 } from "./keyframes";

/* The camera: one shot, round one car. Every chapter is composed about the part of the car it is about
   (set/choreography.ts); between two of them the car drives, and the camera goes along with it, low before its
   nose or chasing its tail, with the car in the middle of the frame (look/passage.ts). */

/** A shot within a stop: `at` its place in the stop (0–1). */
type Shot = Omit<Keyframe, "at"> & { at: number };
const stops: StopId[] = lap.stops.map((s) => s.id);
/** The middle of panel i of n: where its shot settles. */
const beat = (i: number, n: number) => (i + 0.5) / n;

/** Where each project's camera stands and looks, about the car: a different part of it comes out in front each
    time, and its screen stands beyond (set/build.ts puts it there). */
export const PIT: { pos: Vec3; look: Vec3; fov: number; shift: number; focus: number }[] = [
  { pos: [-0.3, 1.2, 6.2], look: [0.15, 1.0, 1.6], fov: 36, shift: -1, focus: 7.5 },
  { pos: [2.4, 1.2, 5.2], look: [-0.1, 0.98, 1.4], fov: 37, shift: 1, focus: 7 },
  { pos: [4.0, 1.25, -3.2], look: [0.1, 1.0, -2.05], fov: 38, shift: -1, focus: 5.6 },
];

/** The finish's still frame: low, before the front wheel, the lamps over the car. */
const LAUNCH_SHOT: Omit<Shot, "at"> = { pos: [-3.1, 0.5, 5.2], look: [0.1, 1.05, -0.5], fov: 36, shift: 1, roll: 0.5, focus: 5 };

const n = BEATS.paddock;
/** Each stop's shots. One stop's film ends where the next one's starts. */
const shots: Record<StopId, Shot[]> = {
  grid: [
    { at: 0, pos: [1.35, 0.4, 5.9], look: [0.05, 0.9, -0.6], fov: 34, shift: 1, roll: -1.5, focus: 3.6 },
    { at: 0.42, pos: [1.0, 0.44, 5.5], look: [0.02, 0.88, -0.4], fov: 34, shift: 1, roll: -1, focus: 3.2 },
    { at: 0.75, pos: [-0.1, 0.75, 5.5], look: [0, 0.7, 0.4], fov: 38, shift: 0.3 },
  ],
  "f1-simulator": [
    { at: 0, pos: [-1.5, 0.62, 6.6], look: [0, 0.5, 0.2], fov: 48, shift: 0 },
    // Over the bare cockpit; then past it, to the race on the wall.
    { at: 0.25, pos: [-2.7, 1.75, 4.3], look: [0.3, 0.86, 0], fov: 37, shift: 1, roll: 1, focus: 4.6 },
    { at: 0.5, pos: [-2.2, 1.65, 4.8], look: [0.4, 1.0, -0.4], fov: 36, shift: 1, focus: 6 },
    { at: 0.75, pos: [-1.6, 1.6, 5.2], look: [0.5, 1.2, -0.8], fov: 35, shift: 1, focus: 8 },
  ],
  "lap-delta": [
    { at: 0, pos: [2.4, 0.6, 6.0], look: [0, 0.5, 0.2], fov: 50, shift: 0 },
    // On the wheel and the hub it left; then past them, to the two laps on the wall.
    { at: 0.25, pos: [4.1, 1.0, 4.7], look: [0.52, 0.92, 1.24], fov: 37, shift: -1, roll: -1, focus: 3 },
    { at: 0.5, pos: [4.0, 1.15, 4.6], look: [0.48, 1.0, 1.1], fov: 37, shift: -1, focus: 3.4 },
    { at: 0.75, pos: [3.6, 1.55, 4.5], look: [0.2, 1.2, 1.0], fov: 37, shift: -1, focus: 7 },
  ],
  "vehicle-counter": [
    { at: 0, pos: [-2.1, 1.0, 6.3], look: [0, 0.5, 0.2], fov: 50, shift: 0 },
    { at: 0.25, pos: [-2.3, 2.7, 5.3], look: [0.3, 0.6, 0.7], fov: 44, shift: 1, roll: 2, focus: 5.4 },
    { at: 0.52, pos: [-2.1, 1.7, 5.7], look: [0.05, 0.9, 0], fov: 40, shift: 1, roll: 1, focus: 5.4 },
    { at: 0.77, pos: [-1.5, 0.9, 6.0], look: [0.15, 1.0, -0.2], fov: 39, shift: 1, focus: 5 },
  ],
  "pit-lane": [
    { at: 0, pos: [-1.1, 0.55, 6.7], look: [0, 0.5, 0.2], fov: 50, shift: 0 },
    ...PIT.map((p, i) => ({ ...p, at: beat(i, PIT.length) })).flatMap((p, i) =>
      // Round the side of the car to its tail.
      i === PIT.length - 1 ? [{ at: beat(i - 0.5, PIT.length), pos: [4.9, 1.4, 1.2] as Vec3, look: [0, 0.9, -0.1] as Vec3, fov: 38, shift: 0 }, p] : [p],
    ),
  ],
  paddock: [
    // Behind it now, chasing it into the white.
    { at: 0, pos: [1.5, 1.2, -6.7], look: [0, 0.5, -0.2], fov: 50, shift: 0 },
    // A role each, walking round the car as it comes apart; then the degree, and how it is done. The words keep
    // to one side and the car whole in the other: in a white room nothing dark sets them off from it
    // (tests/lap-clear.test.ts).
    { at: beat(-0.14, n), pos: [2.8, 1.3, -6.4], look: [0, 0.6, -0.3], fov: 38, shift: 1 },
    { at: beat(0.25, n), pos: [5.5, 1.55, -5.7], look: [0, 0.62, -0.2], fov: 37, shift: 1 },
    { at: beat(1, n), pos: [8.4, 2.0, -0.6], look: [0, 0.65, 0.1], fov: 37, shift: 1 },
    { at: beat(roles.length - 1, n), pos: [6.8, 3.0, 7.6], look: [0, 0.8, 0.1], fov: 38, shift: 1 },
    { at: beat(roles.length, n), pos: [2.1, 2.7, 9.0], look: [0, 0.6, 0.2], fov: 38, shift: 1 },
    { at: beat(roles.length + 1, n), pos: [-1.6, 2.1, 9.4], look: [0, 0.42, 0.2], fov: 38, shift: 1 },
    { at: beat(roles.length + 1.4, n), pos: [-2.9, 2.4, 9.2], look: [0, 0.42, 0.2], fov: 39, shift: 1 },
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

/** The camera at lap progress t. */
export const PATH: (t: number) => Pose = createPath(KEYFRAMES);
