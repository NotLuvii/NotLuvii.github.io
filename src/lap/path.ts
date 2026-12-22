import { lap, more, roles } from "../content";
import { BEATS, chapterAt, globalT, type StopId } from "./chapters";
import { createPath, type Keyframe, type Pose, type Vec3 } from "./keyframes";

/* The camera: seven short films, one a set, each composed about the car at the middle of its set. One set
   gives way to the next inside the light between them (look/passage.ts), so each film starts and ends at a
   run, and nothing joins their ends. */

/** A shot within a stop: `at` its place in the stop (0–1). */
type Shot = Omit<Keyframe, "at"> & { at: number };
const stops: StopId[] = lap.stops.map((s) => s.id);
/** The middle of panel i of n: where its shot settles. */
const beat = (i: number, n: number) => (i + 0.5) / n;

/** Where each project's camera stands and looks (the first has the big screen), about the car: a different
    part of it stands in front each time, and its board beyond (set/build.ts puts it there). */
export const PIT: { pos: Vec3; look: Vec3; fov: number; shift: number }[] = [
  { pos: [-3.5, 0.95, 4.5], look: [1.2, 1.1, -1.7], fov: 36, shift: 1 },
  { pos: [-3.3, 0.7, 2.9], look: [0.3, 0.98, 0.2], fov: 37, shift: 1 },
  { pos: [-1.9, 1.05, 4.6], look: [0, 1.0, 0.4], fov: 36, shift: -1 },
  { pos: [0.7, 0.55, 5.6], look: [0.2, 0.9, 0.9], fov: 34, shift: 1 },
  { pos: [3.1, 0.8, 3.3], look: [0.1, 1.0, -0.2], fov: 37, shift: -1 },
  { pos: [3.9, 0.75, -2.6], look: [0.2, 1.0, -0.9], fov: 38, shift: 1 },
  { pos: [2.2, 0.95, -5.2], look: [0, 1.0, -1.2], fov: 36, shift: -1 },
];

const n = BEATS.paddock;
const shots: Record<StopId, Shot[]> = {
  grid: [
    { at: 0, pos: [1.35, 0.4, 5.9], look: [0.05, 0.9, -0.6], fov: 34, shift: 1, roll: -1.5, focus: 3.6 },
    { at: 0.42, pos: [1.0, 0.44, 5.4], look: [0.02, 0.92, -0.6], fov: 34, shift: 1, roll: -1, focus: 3.2 },
    { at: 0.72, pos: [0.1, 0.62, 5.4], look: [0, 1.2, -1.2], fov: 36, shift: 0.2 },
    { at: 1, pos: [0, 1.15, 4.6], look: [0, 1.7, -4], fov: 58, shift: 0 },
  ],
  "scam-detection": [
    { at: 0, pos: [-3.6, 1.5, 4.8], look: [1.6, 1.2, -2.6], fov: 46, shift: 0.4 },
    { at: 0.25, pos: [-1.9, 0.86, 3.1], look: [0.9, 1.32, -2.6], fov: 36, shift: 1, roll: 1, focus: 5.6 },
    { at: 0.52, pos: [-1.5, 1.35, 3.9], look: [1.3, 1.45, -2.6], fov: 33, shift: 1, focus: 6.6 },
    { at: 0.76, pos: [-0.7, 1.75, 4.4], look: [1.72, 1.52, -2.7], fov: 31, shift: 1, focus: 7.4 },
    { at: 1, pos: [1.2, 1.6, 0.1], look: [1.6, 1.62, -2.6], fov: 50, shift: 0 },
  ],
  "resume-analyzer": [
    { at: 0, pos: [3.8, 1.7, 3.6], look: [-1.6, 1.1, -2.4], fov: 46, shift: -0.4 },
    { at: 0.25, pos: [2.5, 0.95, 2.9], look: [-0.9, 1.2, -2.2], fov: 36, shift: -1, roll: -1, focus: 5.4 },
    { at: 0.52, pos: [1.7, 1.4, 3.7], look: [-1.2, 1.4, -2.4], fov: 34, shift: -1, focus: 6.6 },
    { at: 0.76, pos: [0.9, 1.8, 4.6], look: [-1.55, 1.5, -2.4], fov: 33, shift: -1, focus: 7.2 },
    { at: 1, pos: [-1, 1.6, -0.2], look: [-1.8, 1.6, -2.6], fov: 50, shift: 0 },
  ],
  "vehicle-counter": [
    { at: 0, pos: [-2.6, 3.4, 5.6], look: [0.4, 0.8, -1], fov: 44, shift: 0.4 },
    { at: 0.25, pos: [-1.9, 2.75, 4.5], look: [0.3, 0.95, -0.9], fov: 40, shift: 1, roll: 2, focus: 5.2 },
    { at: 0.55, pos: [-1.3, 2.5, 4.3], look: [0.5, 1.0, -0.9], fov: 38, shift: 1, roll: 1, focus: 5 },
    { at: 0.78, pos: [0.3, 1.9, 7.6], look: [0.75, 1.15, -1], fov: 34, shift: 1, focus: 6.4 },
    { at: 1, pos: [1.3, 1.5, 2.4], look: [1.1, 1.5, -2.6], fov: 50, shift: 0 },
  ],
  "pit-lane": [
    { at: 0, pos: [-4.6, 1.5, 5.2], look: [1.2, 1, -1.6], fov: 46, shift: 0.3 },
    ...PIT.slice(0, more.length).map((p, i) => ({ ...p, at: beat(i, more.length) })),
    { at: 1, pos: [0.6, 2.2, -5.4], look: [0, 1.1, -0.6], fov: 52, shift: 0 },
  ],
  paddock: [
    { at: 0, pos: [3.4, 1.4, 5.2], look: [0, 0.6, 0.4], fov: 44, shift: 0.3 },
    // A role each, walking round the car as it comes apart; then the degree.
    { at: beat(0, n), pos: [3.0, 1.1, 5.2], look: [0, 0.55, 0.6], fov: 34, shift: 1 },
    { at: beat(1, n), pos: [4.9, 1.7, 4.2], look: [0, 0.65, 0.2], fov: 37, shift: -1 },
    { at: beat(roles.length - 1, n), pos: [7.2, 2.8, -3.4], look: [0, 0.8, -0.2], fov: 38, shift: 1 },
    { at: beat(roles.length, n), pos: [4.2, 3.4, -7.6], look: [0, 0.8, -0.2], fov: 38, shift: -1 },
    // How it is done, then the whole car open, the skills on its parts.
    { at: beat(roles.length + 1, n), pos: [-5.0, 2.9, -7.6], look: [0, 0.8, -0.1], fov: 38, shift: 1 },
    { at: beat(roles.length + 2, n), pos: [-7.2, 4.1, 4.6], look: [0, 0.35, 0.2], fov: 37, shift: 0 },
    { at: 1, pos: [-4.2, 2.2, 3.2], look: [0, 0.7, 0], fov: 54, shift: 0 },
  ],
  contact: [
    { at: 0, pos: [-1.9, 1.5, -6.2], look: [0.3, 0.7, 0.4], fov: 46, shift: 0.4 },
    { at: 0.4, pos: [-1.5, 0.56, -5.7], look: [0.05, 0.85, 0.6], fov: 34, shift: 1, roll: 1, focus: 3.3 },
    { at: 1, pos: [-1.2, 0.5, -5.9], look: [0.05, 0.88, 0.6], fov: 33, shift: 1, roll: 0.5, focus: 3.6 },
  ],
};

const paths = stops.map((s) => createPath(shots[s]));

/** Every keyframe along the lap, its `at` as lap progress: ?s jumps to one, by its place in this list. */
export const KEYFRAMES: Keyframe[] = stops.flatMap((s, i) =>
  shots[s]
    // The end of one stop is the start of the next.
    .filter((k) => i === stops.length - 1 || k.at < 1)
    .map((k) => ({ ...k, at: globalT(i, k.at) })),
);

/** The camera at lap progress t, on that chapter's set. */
export function PATH(t: number): Pose {
  const { index, local } = chapterAt(t);
  return paths[index](local);
}
