import { lap } from "../../content";
import { BEATS, screensAt, SPANS, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";

/* The lap is one shot of one car. In each section a part of it comes forward, and goes home before the car
   drives on: this says which, where to, and when. All of it follows the scroll. */

/** Where a part stands away from its place on the car: metres, and turns (radians) about its own middle, or
    `about` a point of the car, for parts that go as one. */
export type Place = { at: Vec3; turn: Vec3; about?: Vec3 };
/** A part's (or a few parts') turn in front of the camera: when it leaves and when it is home again, in
    screens of scroll from its stop's start. */
export type Cue = { stop: StopId; parts: Record<string, Place>; out: [number, number]; back: [number, number] };

const ids = lap.stops.map((s) => s.id) as StopId[];
const place = (at: Vec3, turn: Vec3 = [0, 0, 0], about?: Vec3): Place => ({ at, turn, about });
/** The pit lane: the part each project's words name (lap.car.whyPit), in their order. */
const PIT_PARTS: Record<string, Place>[] = [
  { "front-wing": place([-0.1, 0.62, 0.8], [0.5, 0.35, 0.1]) },
  { nose: place([0, 0.5, 0.7], [0.3, 0.7, 0]) },
  { "rear-wing": place([0.1, 0.42, -0.25], [0.15, -0.85, 0]) },
];
const PIT_BEAT = SPANS["pit-lane"] / BEATS["pit-lane"];
/** When a stop's part leaves and is home again: once the car has stopped, and before it pulls away. */
const stay = (stop: StopId): Pick<Cue, "out" | "back"> => ({ out: [0.6, 1.2], back: [SPANS[stop] - 1.25, SPANS[stop] - 0.6] });
/** A sector's: as the camera swings to it (path.ts), and before it goes into the car. */
const SWUNG = SPANS["f1-simulator"] / BEATS["f1-simulator"];
const close: Pick<Cue, "out" | "back"> = { out: [SWUNG - 0.25, SWUNG + 0.15], back: [SPANS["f1-simulator"] - 0.72, SPANS["f1-simulator"] - 0.3] };

export const CUES: Cue[] = [
  // The cover off, and the cockpit bare.
  { stop: "f1-simulator", parts: { cover: place([1.3, 0.2, -1.0], [-0.1, 0.2, -0.3]) }, ...close },
  { stop: "lap-delta", parts: { "wheel-front-left": place([0.8, 0.3, 0.55], [0, -0.35, 0]) }, ...close },
  ...PIT_PARTS.map((parts, k): Cue => ({
    stop: "pit-lane",
    parts,
    out: k === 0 ? stay("pit-lane").out : [k * PIT_BEAT, (k + 0.4) * PIT_BEAT],
    back: k === PIT_PARTS.length - 1 ? stay("pit-lane").back : [(k + 0.8) * PIT_BEAT, (k + 1) * PIT_BEAT],
  })),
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
