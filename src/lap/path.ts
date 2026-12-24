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

const n = BEATS.paddock;
/** Each stop's shots. One stop's film ends where the next one's starts. */
const shots: Record<StopId, Shot[]> = {
  grid: [
    { at: 0, pos: [1.35, 0.4, 5.9], look: [0.05, 0.9, -0.6], fov: 34, shift: 1, roll: -1.5, focus: 3.6 },
    { at: 0.42, pos: [1.0, 0.44, 5.5], look: [0.02, 0.88, -0.4], fov: 34, shift: 1, roll: -1, focus: 3.2 },
    { at: 0.75, pos: [-0.1, 0.75, 5.5], look: [0, 0.7, 0.4], fov: 38, shift: 0.3 },
  ],
  // The three tools, each the way the paddock does it: the car whole in the larger share of the frame, and the
  // camera walking round it all the while the words are read (tests/lap-clear.test.ts).
  "f1-simulator": [
    { at: 0, pos: round(-20, 6.8, 0.7), look: [0, 0.5, 0.2], fov: 48, shift: 0 },
    // The race on its screen beyond the bare cockpit; then round to the nose, and the car alone.
    { at: 0.1, pos: round(-53, 7.7, 1.5), look: [0, 1.2, 0], fov: 37, shift: 1, roll: 0.6, focus: 9 },
    { at: 0.42, pos: round(-31, 7.6, 1.7), look: [0, 1.2, 0], fov: 37, shift: 1, focus: 9 },
    { at: 0.62, pos: round(-13, 7.0, 2.3), look: [0, 0.55, 0.1], fov: 36, shift: 1, focus: 6 },
    { at: 0.84, pos: round(5, 6.4, 2.6), look: [0, 0.4, 0.2], fov: 36, shift: 1, focus: 5.4 },
  ],
  "lap-delta": [
    { at: 0, pos: round(20, 6.6, 0.7), look: [0, 0.5, 0.2], fov: 50, shift: 0 },
    // The two laps beyond the wheel that has come off; then round to its side, and the glowing brake.
    { at: 0.2, pos: round(33, 7.7, 1.4), look: [0, 1.15, 0.3], fov: 37, shift: -1, roll: -0.6, focus: 8.6 },
    { at: 0.42, pos: round(47, 7.9, 1.4), look: [0, 1.15, 0.3], fov: 37, shift: -1, focus: 8.6 },
    { at: 0.62, pos: round(62, 8.0, 1.1), look: [0, 0.55, 0.3], fov: 36, shift: -1, focus: 5.6 },
    { at: 0.84, pos: round(80, 8.3, 0.9), look: [0, 0.5, 0.3], fov: 36, shift: -1, focus: 6 },
  ],
  "vehicle-counter": [
    { at: 0, pos: round(62, 6.8, 1.0), look: [0, 0.5, 0.2], fov: 50, shift: 0 },
    // From as high as the camera that watches the road; then down to the car it has boxed.
    { at: 0.2, pos: round(50, 8.4, 2.9), look: [0, 1.25, 0], fov: 38, shift: 1, roll: 0.8, focus: 9.4 },
    { at: 0.42, pos: round(36, 8.2, 2.6), look: [0, 1.25, 0], fov: 38, shift: 1, focus: 9.4 },
    { at: 0.62, pos: round(19, 7.7, 2.0), look: [0, 0.55, 0], fov: 37, shift: 1, focus: 6 },
    { at: 0.84, pos: round(1, 7.2, 1.3), look: [0, 0.55, 0], fov: 37, shift: 1, focus: 5.4 },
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

/** The camera at lap progress t. */
export const PATH: (t: number) => Pose = createPath(KEYFRAMES);
