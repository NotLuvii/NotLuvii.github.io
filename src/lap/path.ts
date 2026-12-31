import { lap } from "../content";
import { beatAt, BEATS, globalT, panelFrom, SPANS, type StopId } from "./chapters";
import { createPath, type Keyframe, type Pose, type Vec3 } from "./keyframes";

/* The camera: one shot, round one car. In the sectors the car floats where its fall ended, and in the pit lane where it
   stopped: each project starts with the whole of it, then the camera swings round it to the part that does what the
   project does, close up and in the middle of the frame (swings.ts). From one sector to the next it goes through the
   car: down the cockpit and out by a front wheel, and in by a side pod and out of the exhaust. Where the car
   drives, the camera goes along with it, with the car in the middle of the frame (look/passage.ts). */

/** A shot within a stop: `at` its place in the stop (0–1). `swing`: the camera doesn't follow the scroll there from
    the one before: it swings to it as the scroll arrives. */
type Shot = Omit<Keyframe, "at"> & { at: number; swing?: true };
const stops: StopId[] = lap.stops.map((s) => s.id);
/** The middle of panel i of n: where its shot settles. */
const beat = (i: number, n: number) => (i + 0.5) / n;

/** A place round the car: `turn` degrees from its nose (towards its left, +x), `far` metres off, `high`. */
const round = (turn: number, far: number, high: number): Vec3 => [far * Math.sin((turn * Math.PI) / 180), high, far * Math.cos((turn * Math.PI) / 180)];

/** The start and the finish: low behind the car, which faces the lights as a car on a grid does. The words have the
    left, and the car goes away to the right of them. */
const GRID_SHOT: Omit<Shot, "at"> = { pos: [-3.5, 0.62, -5.5], look: [0.1, 1.0, 1.0], fov: 38, shift: 1, focus: 5 };
const LAUNCH_SHOT: Omit<Shot, "at"> = { pos: [-3.9, 0.7, -6.2], look: [0.2, 1.05, 1.0], fov: 38, shift: 1, focus: 6 };

type View = Omit<Shot, "at" | "swing">;
/** The part each sector is about, close up, low in the picture as its recording plays over it (set/wall.ts): it is sharp
    from the part to as `deep` as the recording. */
export const PARTS: Record<"f1-simulator" | "lap-delta" | "vehicle-counter", View> = {
  // The driver's own eyes: over the wheel, to the race ahead.
  "f1-simulator": { pos: [-0.02, 0.77, 0.04], look: [0, 1.05, 2], fov: 62, shift: 0.2, focus: 1.6, deep: 7 },
  // The front wheel, with the two laps' speeds standing on it. Seen from the right, the car goes the way they read.
  "lap-delta": { pos: [-3.1, 1.0, 2.35], look: [-0.7, 1.08, 1.75], fov: 43, shift: 0.2, focus: 2.4, deep: 6.8 },
  // Over the camera's shoulder, to the road it watches.
  "vehicle-counter": { pos: [0.42, 1.36, -1.7], look: [0, 1.32, 0.3], fov: 42, shift: 0.2, focus: 1.5, deep: 7 },
};
/** The pit lane's projects: the whole car for the name, then the part, close up. Each is named from a place between the part
    before it and its own, so that no swing goes far round the car (tests/lap-swings.test.ts); and no two of the six from
    the same one: from behind, from ahead, from high at its tail; here from ahead on its right, from high up, and lowest of all, ahead on its left. */
export const PIT: { whole: View; part: View }[] = [
  // Where each whole car is looked at puts it in the middle, between the menu and its name (tests/lap-clear.test.ts). It is
  // taken from far off through a long lens, as cars are photographed: near by, a wide one swells what is nearest.
  { whole: { pos: round(-46.8, 12.37, 1.21), look: [0.255, -0.119, 0.18], fov: 19.6, shift: 0 }, part: { pos: [-1.0, 0.62, 4.3], look: [0, 0.84, 2.15], fov: 42, shift: 0.2, focus: 2.1, deep: 8.2 } },
  { whole: { pos: round(56, 9.24, 12.35), look: [0.417, -0.304, 0.54], fov: 21.2, shift: 0 }, part: { pos: [-1.35, 0.92, 3.75], look: [0, 1.03, 1.6], fov: 42, shift: 0.2, focus: 2.3, deep: 8 } },
  { whole: { pos: round(60, 12.3, 0.8), look: [-0.134, -0.081, 0.25], fov: 20.9, shift: 0 }, part: { pos: [2.3, 1.12, -3.57], look: [0, 1.15, -2.05], fov: 42, shift: 0.2, focus: 2.6, deep: 7.8 } },
];

/** The same place, `by` degrees further round the car. */
const turned = ([x, y, z]: Vec3, by: number): Vec3 => round((Math.atan2(x, z) * 180) / Math.PI + by, Math.hypot(x, z), y);

/** A place in a sector, in screens past its line; where each of its panels starts; and the same for the pit lane. */
const sector = (screens: number) => screens / SPANS["f1-simulator"];
const STEP = [0, 1, 2].map((b) => b / BEATS["f1-simulator"]);
const lane = (screens: number) => screens / SPANS["pit-lane"];
/** Inside the car, between two sectors, it is dark but for the air that shows the way (set/through.ts), sharp all along it. */
const DARK = { shift: 0, focus: 0.5, deep: 6 };
/** Where the camera is on the line: down the cockpit, where the way bends to the left front wheel; and inside a side pod. */
const FOOTWELL: View = { pos: [-0.05, 0.42, 1.13], look: [0.11, 0.44, 1.46], fov: 56, ...DARK };
const POD: View = { pos: [-0.45, 0.38, -0.3], look: [-0.38, 0.45, -0.75], fov: 56, ...DARK };

/** Where the camera swings to the car's nose after its leap, in screens past the pit lane's line. */
const ROUND = 0.62;

const n = BEATS.paddock;
/** A walk round the car in the paddock, from one place to the other (each: at which panel, degrees from its nose, how far
    off, how high), setting off and stopping softly; `wide`: how far off it is half way, where the car is side on. */
const walk = (a: number[], b: number[], wide: number): Shot[] =>
  Array.from({ length: 11 }, (_, i) => {
    const u = i / 10;
    const k = u * u * (3 - 2 * u);
    const [at, turn, far, high] = a.map((v, j) => v + (b[j] - v) * (j ? k : u));
    return { at: beat(at, n), pos: round(turn, far + (wide - (a[2] + b[2]) / 2) * Math.sin(Math.PI * k), high), look: [0, 0.6 - 0.05 * k, 0], fov: 46 - 2 * k, shift: 1.15 };
  });
/** Each stop's shots. One stop's film ends where the next one's starts. */
const shots: Record<StopId, Shot[]> = {
  grid: [
    { at: 0, ...GRID_SHOT },
    { at: 0.42, ...GRID_SHOT, pos: [-3.75, 0.62, -5.1] },
    { at: 0.75, pos: round(-128, 6.3, 0.75), look: [0, 0.6, 0.2], fov: 40, shift: 0.3 },
  ],
  // The three tools. Each: the whole car, large, over its name; its part, close up, with the recording beyond it;
  // and the part from its other side, for its limits. Their places in screens of scroll.
  "f1-simulator": [
    { at: 0, pos: round(-138, 6.8, 0.8), look: [0, 0.5, 0.2], fov: 48, shift: 0 },
    { at: sector(0.6), pos: round(-127.4, 13.2, 2.75), look: [-0.043, -0.233, 0.034], fov: 19.1, shift: 0 },
    { at: sector(1.35), pos: round(-118.9, 13, 2.48), look: [-0.066, -0.18, 0.097], fov: 19, shift: 0 },
    { at: STEP[1], swing: true, ...PARTS["f1-simulator"] },
    { at: sector(2.75), ...PARTS["f1-simulator"], pos: [0.015, 0.75, 0.09] },
    { at: STEP[2], swing: true, pos: [-0.75, 1.5, 1.45], look: [0, 0.55, 0.25], fov: 44, shift: 0.2, focus: 1.6 },
    { at: sector(3.4), pos: [-1.0, 1.45, 1.1], look: [0, 0.55, 0.25], fov: 44, shift: 0.2, focus: 1.6 },
    // Into the cockpit, and down it.
    { at: sector(3.8), pos: [-0.16, 1.02, 0.06], look: [0, 0.5, 0.9], fov: 48, shift: 0, focus: 0.7 },
    // Over the wheel, and under the edge of the bodywork.
    { at: sector(3.95), pos: [-0.02, 0.77, 0.42], look: [0, 0.45, 0.86], fov: 52, shift: 0, focus: 0.5 },
    { at: sector(4.05), pos: [0, 0.545, 0.64], look: [0, 0.4, 1.0], fov: 56, ...DARK },
  ],
  "lap-delta": [
    { at: 0, ...FOOTWELL },
    // Out by the front wheel, which this sector is about, and round it, until the whole car is behind it.
    { at: sector(0.08), pos: [0.06, 0.47, 1.45], look: [0.42, 0.45, 1.66], fov: 56, ...DARK },
    { at: sector(0.15), pos: [0.27, 0.52, 1.58], look: [0.74, 0.4, 1.62], fov: 56, shift: 0, focus: 0.5, deep: 2 },
    { at: sector(0.29), pos: [0.47, 0.66, 2.2], look: [0.8, 0.38, 1.55], fov: 52, shift: 0, focus: 0.6, deep: 2 },
    { at: sector(0.43), pos: [1.1, 0.9, 3.4], look: [0.4, 0.35, 1.4], fov: 46, shift: 0 },
    { at: sector(0.6), pos: round(23.5, 6.9, 1.7), look: [0.06, 0.13, 0.67], fov: 25, shift: 0 },
    { at: sector(0.77), pos: round(27.1, 11.81, 2.79), look: [-0.231, -0.096, 0.118], fov: 16.7, shift: 0 },
    { at: sector(0.85), pos: round(23.7, 12.47, 2.88), look: [-0.207, -0.085, 0.099], fov: 15.8, shift: 0 },
    { at: sector(1.35), pos: round(16.5, 12.25, 2.77), look: [-0.172, -0.097, 0.064], fov: 15.7, shift: 0 },
    { at: STEP[1], swing: true, ...PARTS["lap-delta"] },
    { at: sector(2.75), ...PARTS["lap-delta"], pos: [-3.07, 1.02, 2.17] },
    // Closer on the same two lines: as few as the samples they are drawn from.
    { at: STEP[2], swing: true, pos: [-2.5, 1.35, 1.0], look: [-0.7, 1.0, 1.95], fov: 44, shift: 0.2, focus: 1.8, deep: 7 },
    { at: sector(3.36), pos: [-2.42, 1.3, 1.15], look: [-0.7, 0.98, 1.95], fov: 44, shift: 0.2, focus: 1.8, deep: 7 },
    // Into the side pod's inlet.
    { at: sector(3.74), pos: [-1.1, 0.74, 1.5], look: [-0.5, 0.42, 0.3], fov: 44, shift: 0, focus: 1.2 },
    { at: sector(3.9), pos: [-0.62, 0.48, 0.92], look: [-0.49, 0.37, 0.1], fov: 48, shift: 0, focus: 0.7 },
    { at: sector(4.05), pos: [-0.5, 0.35, 0.29], look: [-0.48, 0.36, -0.3], fov: 54, ...DARK },
  ],
  "vehicle-counter": [
    { at: 0, ...POD },
    // Out of the exhaust, to the rear wing, and round it, until the whole car is behind it.
    { at: sector(0.08), pos: [-0.37, 0.46, -0.68], look: [-0.24, 0.6, -1.2], fov: 56, ...DARK },
    { at: sector(0.15), pos: [-0.27, 0.6, -1.02], look: [0.0, 0.72, -1.8], fov: 56, shift: 0, focus: 0.5, deep: 2 },
    { at: sector(0.27), pos: [-0.62, 1.0, -1.5], look: [-0.05, 0.72, -1.83], fov: 52, shift: 0, focus: 0.6, deep: 2 },
    { at: sector(0.46), pos: [-1.7, 1.4, -2.8], look: [-0.1, 0.62, -1.6], fov: 46, shift: 0 },
    { at: sector(0.61), pos: round(-152, 6.1, 2.65), look: [-0.14, 0.26, -1.2], fov: 34, shift: 0 },
    { at: sector(0.78), pos: round(-150, 10.7, 5.6), look: [-0.17, -0.27, -0.6], fov: 21.1, shift: 0 },
    { at: sector(0.86), pos: round(-143.9, 11.99, 7.76), look: [-0.084, -0.528, -0.203], fov: 18.7, shift: 0 },
    { at: sector(1.35), pos: round(-133.3, 12.03, 8.45), look: [-0.159, -0.563, -0.105], fov: 18.9, shift: 0 },
    { at: STEP[1], swing: true, ...PARTS["vehicle-counter"] },
    { at: sector(2.75), ...PARTS["vehicle-counter"], pos: [0.3, 1.38, -1.75] },
    // And from over its other shoulder.
    { at: STEP[2], swing: true, pos: [-1.02, 1.4, -1.25], look: [0, 1.0, -0.2], fov: 38, shift: 0.2, focus: 1.45 },
    { at: sector(3.36), pos: [-1.12, 1.38, -1.06], look: [0, 1.0, -0.2], fov: 38, shift: 0.2, focus: 1.45 },
    // Then on ahead of the car as it pulls away, and low, looking where it is going: the car is behind the
    // camera now, and goes over it (look/passage.ts).
    { at: sector(3.65), pos: [-1.8, 1.25, 1.3], look: [0.5, 0.8, 1.7], fov: 44, shift: 0 },
    { at: sector(3.86), pos: [-1.9, 1.0, 3.5], look: [0.2, 0.6, 6.4], fov: 50, shift: 0 },
    { at: sector(4.02), pos: [-1.1, 0.42, 5.3], look: [0, 0.85, 12], fov: 58, shift: 0 },
    { at: sector(4.15), pos: [-0.2, 0.28, 2.5], look: [0.03, 1.05, 8.2], fov: 62, shift: 0 },
  ],
  "pit-lane": [
    // Under the car, and out behind it as it comes down again; on round its right side, then to its nose in one swing.
    { at: 0, pos: [-0.02, 0.27, 0.3], look: [0, 1.15, 5.6], fov: 62, shift: 0 },
    { at: lane(0.09), pos: [0.04, 0.29, -2.8], look: [0, 1.0, 2.2], fov: 61, shift: 0 },
    { at: lane(0.16), pos: [0, 0.33, -4.3], look: [0, 0.85, 1], fov: 57, shift: 0 },
    { at: lane(0.3), pos: [-0.5, 0.42, -6.0], look: [0, 0.6, 0], fov: 50, shift: 0 },
    { at: lane(0.55), pos: round(-142, 6.8, 0.9), look: [0, 0.4, 0], fov: 44, shift: 0 },
    ...PIT.flatMap(({ whole, part }, i): Shot[] => {
      const [name, does, end] = [0, 1, 2].map((b) => panelFrom("pit-lane", 2 * i + b));
      return [
        { ...whole, at: i === 0 ? lane(ROUND) : lane(name), swing: true },
        { ...whole, at: lane(does - 0.05), pos: turned(whole.pos, 7) },
        { ...part, at: beatAt("pit-lane", 2 * i + 1), swing: true },
        { ...part, at: lane(end - (i === PIT.length - 1 ? 0.6 : 0.05)), pos: turned(part.pos, 2.4) },
      ];
    }),
  ],
  paddock: [
    // Behind it now, following it down.
    { at: 0, pos: [1.5, 1.2, -6.7], look: [0, 0.5, -0.2], fov: 50, shift: 0 },
    // A role each, close by the car and further round it each time, as it comes apart; then how it is all done. The
    // words keep to one side and the car whole of them in the other (tests/lap-clear.test.ts).
    { at: beat(-0.1, n), pos: round(158, 5.0, 0.9), look: [0, 0.55, 0], fov: 44, shift: 1.15 },
    { at: beat(0.25, n), pos: round(150, 4.8, 1.0), look: [0, 0.55, 0], fov: 46, shift: 1.15 },
    { at: beat(0.75, n), pos: round(146, 5.5, 1.5), look: [0, 0.55, 0], fov: 46, shift: 1.15 },
    ...walk([1.15, 138, 6.0, 1.6], [1.9, 2, 8.1, 1.1], 9.9),
    { at: beat(2.1, n), pos: round(-3, 7.4, 1.1), look: [0, 0.55, 0], fov: 44, shift: 1.15 },
    { at: beat(2.35, n), pos: round(-12, 7.2, 1.05), look: [0, 0.55, 0], fov: 44, shift: 1.15 },
    { at: beat(2.75, n), pos: round(-32, 7.0, 0.95), look: [0, 0.5, 0], fov: 44, shift: 1.15 },
    { at: beat(3.3, n), pos: round(-41, 7.65, 0.95), look: [0, 0.5, 0], fov: 44, shift: 1.15 },
    // Then the whole car open in the middle, the skills on its parts.
    { at: beat(3.82, n), pos: [-7.1, 4.0, 4.9], look: [0.1, 0.42, 0.56], fov: 43, shift: 0 },
    { at: beat(4, n), pos: [-7.2, 4.1, 4.6], look: [0.1, 0.4, 0.6], fov: 43, shift: 0 },
  ],
  // The camera arrives as the car stops under the lights, and does not move again: the car leaves it.
  contact: [
    { at: 0, pos: round(-104, 7, 1.2), look: [0, 0.5, 0], fov: 46, shift: 0 },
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
