import { lap, more, roles } from "../content";
import { BEATS, globalT, type StopId } from "./chapters";
import { createPath, type Keyframe, type Pose, type Vec3 } from "./keyframes";

/* The camera: one shot, round one car. Every chapter is composed about the part of the car it is about
   (set/choreography.ts), and between two of them the camera keeps the car in the middle of the light that
   passes behind it. */

/** A shot within a stop: `at` its place in the stop (0–1). */
type Shot = Omit<Keyframe, "at"> & { at: number };
const stops: StopId[] = lap.stops.map((s) => s.id);
/** The middle of panel i of n: where its shot settles. */
const beat = (i: number, n: number) => (i + 0.5) / n;

/** Where each project's camera stands and looks (the first has the big screen), about the car: a different
    part of it comes out in front each time, and its board stands beyond (set/build.ts puts it there). */
export const PIT: { pos: Vec3; look: Vec3; fov: number; shift: number }[] = [
  { pos: [-3.5, 0.95, 4.5], look: [1.5, 1.1, -1.2], fov: 39, shift: 1 },
  { pos: [-2.6, 1.15, 5.1], look: [0.1, 0.98, 1.4], fov: 37, shift: 1 },
  { pos: [-0.3, 1.2, 6.2], look: [0.15, 1.0, 1.6], fov: 36, shift: -1 },
  { pos: [3.9, 1.5, 3.9], look: [0, 1.0, -0.3], fov: 37, shift: 1 },
  { pos: [4.0, 1.25, -3.2], look: [0.1, 1.0, -2.05], fov: 38, shift: -1 },
  { pos: [2.0, 1.3, -5.6], look: [0.1, 1.05, -0.9], fov: 37, shift: 1 },
  { pos: [3.9, 0.85, -2.6], look: [0.4, 0.95, -1.2], fov: 38, shift: -1 },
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
  "scam-detection": [
    { at: 0, pos: [-1.0, 1.15, 5.8], look: [0, 0.55, 0.9], fov: 40, shift: 0 },
    // On the wing; then past it, to the verdict on the wall.
    { at: 0.25, pos: [-1.0, 1.35, 6.1], look: [0.05, 1.06, 3.0], fov: 36, shift: 1, roll: 1, focus: 3.1 },
    { at: 0.5, pos: [-0.85, 1.45, 6.1], look: [0.15, 1.16, 2.6], fov: 35, shift: 1, focus: 3.6 },
    { at: 0.75, pos: [-0.6, 1.75, 5.9], look: [0.25, 1.32, 2.0], fov: 34, shift: 1, focus: 8 },
  ],
  "resume-analyzer": [
    { at: 0, pos: [2.0, 1.3, 5.7], look: [0, 0.55, 0.6], fov: 41, shift: 0 },
    // On the wheel and the hub it left; then past them, to the skills on the wall.
    { at: 0.25, pos: [4.1, 1.0, 4.7], look: [0.3, 0.92, 1.5], fov: 37, shift: -1, roll: -1, focus: 3 },
    { at: 0.5, pos: [4.0, 1.15, 4.6], look: [0.3, 1.0, 1.3], fov: 37, shift: -1, focus: 3.4 },
    { at: 0.75, pos: [3.6, 1.55, 4.5], look: [0.2, 1.2, 1.0], fov: 37, shift: -1, focus: 7 },
  ],
  "vehicle-counter": [
    { at: 0, pos: [0.6, 1.7, 6.2], look: [0, 0.55, 0.2], fov: 42, shift: 0 },
    { at: 0.25, pos: [-2.3, 2.7, 5.3], look: [0.3, 0.6, 0.7], fov: 44, shift: 1, roll: 2, focus: 5.4 },
    { at: 0.52, pos: [-2.1, 1.7, 5.7], look: [0.05, 0.9, 0], fov: 40, shift: 1, roll: 1, focus: 5.4 },
    { at: 0.77, pos: [-1.5, 0.9, 6.0], look: [0.15, 1.0, -0.2], fov: 39, shift: 1, focus: 5 },
  ],
  "pit-lane": [
    { at: 0, pos: [-3.0, 1.2, 5.3], look: [0, 0.6, 0.2], fov: 42, shift: 0 },
    ...PIT.slice(0, more.length).map((p, i) => ({ ...p, at: beat(i, more.length) })),
  ],
  paddock: [
    { at: 0, pos: [5.0, 1.3, 1.2], look: [0, 0.6, 0], fov: 43, shift: 0 },
    // A role each, walking round the car as it comes apart; then the degree.
    { at: beat(0, n), pos: [3.6, 1.2, 5.0], look: [0, 0.55, 0.6], fov: 34, shift: 1 },
    { at: beat(1, n), pos: [4.9, 1.7, 4.2], look: [0, 0.65, 0.2], fov: 37, shift: -1 },
    { at: beat(roles.length - 1, n), pos: [7.2, 2.8, -3.4], look: [0, 0.8, -0.2], fov: 38, shift: 1 },
    { at: beat(roles.length, n), pos: [4.2, 3.4, -7.6], look: [0, 0.8, -0.2], fov: 38, shift: -1 },
    // How it is done, then the whole car open, the skills on its parts.
    { at: beat(roles.length + 1, n), pos: [-5.0, 2.9, -7.6], look: [0, 0.8, -0.1], fov: 38, shift: 1 },
    { at: beat(roles.length + 2, n), pos: [-7.2, 4.1, 4.6], look: [0.1, 0.4, 0.6], fov: 43, shift: 0 },
  ],
  // The camera arrives as the light clears, and does not move again: the car leaves it.
  contact: [
    { at: 0, pos: [-4.6, 1.3, 5.4], look: [0, 0.7, 0], fov: 42, shift: 0 },
    { at: 0.34, ...LAUNCH_SHOT },
    { at: 1, ...LAUNCH_SHOT },
  ],
};

/** Every keyframe along the lap, its `at` as lap progress: ?s jumps to one, by its place in this list. */
export const KEYFRAMES: Keyframe[] = stops.flatMap((s, i) => shots[s].map((k) => ({ ...k, at: globalT(i, k.at) })));

/** The camera at lap progress t. */
export const PATH: (t: number) => Pose = createPath(KEYFRAMES);
