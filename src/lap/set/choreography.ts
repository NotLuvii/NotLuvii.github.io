import { lap } from "../../content";
import { BEATS, screensAt, SPANS, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";

/* The lap is one shot of one car. For each chapter a part of it comes forward, and goes home as the next
   one's leaves: this says which, where to, and when. All of it follows the scroll. */

/** Where a part stands away from its place on the car: metres, and turns (radians) about its own middle, or
    `about` a point of the car, for parts that go as one. */
export type Place = { at: Vec3; turn: Vec3; about?: Vec3 };
/** A part's (or a few parts') turn in front of the camera: when it leaves and when it is home again, in
    screens of scroll from its stop's start. Either may lie across a chapter line, in the light. */
export type Cue = { stop: StopId; parts: Record<string, Place>; out: [number, number]; back: [number, number] };

const ids = lap.stops.map((s) => s.id) as StopId[];
const place = (at: Vec3, turn: Vec3 = [0, 0, 0], about?: Vec3): Place => ({ at, turn, about });
/** Parts that go as one piece. */
const together = (names: string[], p: Place): Record<string, Place> => Object.fromEntries(names.map((n) => [n, p]));
/** The middle of the nose and the front wing. */
const SNOUT: Vec3 = [0, 0.3, 2.1];

/** The pit lane: a part (or a few) for each project after the first, whose subject is the whole car. */
const PIT_PARTS: Record<string, Place>[] = [
  // An app that orders 3D-printed parts: a part.
  { nose: place([-0.2, 0.5, 0.75], [0.3, 0.7, 0]) },
  // Ups and downs, and what holds against them.
  { "front-wing": place([-0.1, 0.62, 0.8], [0.5, 0.35, 0.1]) },
  // Songs into their stems: the body into its layers.
  { cover: place([0, 0.62, 0]), "pod-left": place([0.5, 0.2, 0.1]), "pod-right": place([-0.5, 0.2, 0.1]), engine: place([0, 0.2, 0]) },
  { "rear-wing": place([0.1, 0.42, -0.25], [0.15, -0.85, 0]) },
  { cover: place([0.35, 0.36, -0.15], [0, 0, -0.4]) },
  // Sensors: a rear wheel off, its brake glowing.
  { "wheel-rear-left": place([0.75, 0.3, -0.35], [0, -0.45, 0]) },
];
const PIT_BEAT = SPANS["pit-lane"] / BEATS["pit-lane"];

export const CUES: Cue[] = [
  { stop: "scam-detection", parts: together(["front-wing", "nose"], place([0, 0.6, 0.95], [0.5, -0.32, 0], SNOUT)), out: [-0.1, 0.95], back: [3.0, 3.75] },
  { stop: "resume-analyzer", parts: { "wheel-front-left": place([0.62, 0.34, 1.05], [0, -0.5, 0]) }, out: [-0.15, 0.95], back: [3.0, 3.75] },
  ...PIT_PARTS.map((parts, k): Cue => ({ stop: "pit-lane", parts, out: [(k + 1) * PIT_BEAT - 0.12, (k + 1) * PIT_BEAT + 0.382 * PIT_BEAT], back: [(k + 2) * PIT_BEAT - 0.2, (k + 2) * PIT_BEAT + 0.2] })),
];

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));

/** The parts away from their places at lap progress t, and where they are. */
export function partsAt(t: number): Record<string, Place> {
  const all: Record<string, { at: [number, number, number]; turn: [number, number, number]; about?: Vec3 }> = {};
  for (const c of CUES) {
    const s = screensAt(t, ids.indexOf(c.stop));
    const k = ease((s - c.out[0]) / (c.out[1] - c.out[0])) * (1 - ease((s - c.back[0]) / (c.back[1] - c.back[0])));
    if (k === 0) continue;
    for (const [name, p] of Object.entries(c.parts)) {
      const a = (all[name] ??= { at: [0, 0, 0], turn: [0, 0, 0], about: p.about });
      for (let i = 0; i < 3; i++) {
        a.at[i] += p.at[i] * k;
        a.turn[i] += p.turn[i] * k;
      }
    }
  }
  return all;
}
