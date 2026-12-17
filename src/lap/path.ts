import { garageSlot, HOLD } from "./garages";
import { lap } from "../content";
import { globalT, type StopId } from "./chapters";
import { circuit, CORNERS, PIT_LANE } from "./circuit";
import { createPath, type Keyframe } from "./keyframes";
import { LANDMARKS, type Landmark } from "./landmarks";

/* The camera's lap: it rides the racing line at about driver-eye height, pulls up and out to frame each
   chapter's landmark at its reading moment, drops into the pit lane and stops at a garage per project,
   looks over the paddock, then rises over the final hairpin and comes back down the straight to the finish.
   Every position is a lap position (u), a side offset and a height, so the path follows the circuit. */

type Shot = {
  u: number;
  side?: number;
  height: number;
  lookU: number;
  lookSide?: number;
  lookHeight?: number;
  fov: number;
  roll?: number;
  /** Focus on this landmark (its middle), where the camera looks past it at a reading moment. */
  focusOn?: Landmark;
};

const stops: StopId[] = lap.stops.map((s) => s.id);

/** A keyframe `local` (0 to 1) of the way through `stop`. Positions are lap positions: `side` defaults
    to the racing line there, `lookSide` to the racing line at the look point, `lookHeight` to `height`. */
export function kf(stop: StopId, local: number, o: Shot): Keyframe {
  const k: Keyframe = {
    at: globalT(stops.indexOf(stop), local),
    pos: circuit.at(o.u, o.side ?? circuit.line(o.u), o.height),
    look: circuit.at(o.lookU, o.lookSide ?? circuit.line(o.lookU), o.lookHeight ?? o.height),
    fov: o.fov,
    u: o.u,
  };
  if (o.roll !== undefined) k.roll = o.roll;
  if (o.focusOn) {
    const c = circuit.at(o.focusOn.u, o.focusOn.side, o.focusOn.height + o.focusOn.size[1] / 2);
    k.focus = Math.hypot(c[0] - k.pos[0], c[1] - k.pos[1], c[2] - k.pos[2]);
  }
  return k;
}

/** Metres along the lap, as a lap position. */
const m = (metres: number) => metres / circuit.length;
const T = CORNERS.map((c) => c.u);
const [T1, T2, T3, , T5, T6, T7, T8] = T;
const one = (kind: Landmark["kind"]) => LANDMARKS.find((l) => l.kind === kind)!;
const gantry = one("gantry");
const screen = LANDMARKS.find((l) => l.kind === "screen" && l.stop === "scam-detection")!;
const tower = one("tower");
const bridge = one("bridge");
const paddock = one("paddock");
const finish = one("finish");
const garages = LANDMARKS.filter((l) => l.kind === "garage");
/** Look straight at a landmark's middle. */
const at = (l: Landmark) => ({ lookU: l.u, lookSide: l.side, lookHeight: l.height + l.size[1] / 2 });
/** Driving: on the racing line at eye height, looking `ahead` metres up the line. */
const drive = (u: number, ahead: number, fov: number, height = 1.6) => ({ u, height, lookU: u + m(ahead), lookHeight: height - 0.1, fov });

const pitSide = PIT_LANE.side + 12; // beside the pit wall, far enough back to see a whole garage

export const KEYFRAMES: Keyframe[] = [
  // The grid: high behind the start line, looking up the straight through the gantry; settling down.
  kf("grid", 0, { u: -m(40), side: -4, height: 9, lookU: gantry.u + m(60), lookSide: 0, lookHeight: 3, fov: 46 }),
  kf("grid", 0.45, { u: -m(24), side: -2, height: 5, lookU: gantry.u + m(55), lookSide: 0, lookHeight: 2.5, fov: 48, focusOn: gantry }),
  kf("grid", 0.8, { u: -m(8), height: 2.2, lookU: m(50), lookHeight: 1.8, fov: 50, focusOn: gantry }),

  // Sector 1: flat out up the main straight, then up and out to the screen in turn 1's braking zone.
  kf("scam-detection", 0, drive(m(6), 45, 52)),
  kf("scam-detection", 0.12, drive(m(150), 60, 56)),
  kf("scam-detection", 0.26, drive(m(360), 70, 58)),
  kf("scam-detection", 0.38, { u: screen.u - m(85), side: -1, height: 4, ...at(screen), fov: 48 }),
  kf("scam-detection", 0.5, { u: screen.u - m(48), side: -3, height: 7, ...at(screen), fov: 44 }),
  kf("scam-detection", 0.64, { u: screen.u - m(38), side: -4, height: 7.5, ...at(screen), fov: 42 }),
  kf("scam-detection", 0.78, { u: screen.u - m(14), side: -2, height: 4, lookU: T1, lookHeight: 1.5, fov: 48 }),
  kf("scam-detection", 0.9, drive(T1 - m(30), 30, 50)),

  // Sector 2: through turn 1 and the kink, then up beside the timing tower in the esses.
  kf("resume-analyzer", 0, drive(T1, 30, 50)),
  kf("resume-analyzer", 0.12, drive(T1 + m(45), 35, 52)),
  kf("resume-analyzer", 0.24, drive(T2, 35, 52)),
  kf("resume-analyzer", 0.36, { u: T3 - m(5), height: 6, ...at(tower), fov: 48 }),
  kf("resume-analyzer", 0.5, { u: tower.u - m(40), side: -5, height: 12, ...at(tower), fov: 44 }),
  kf("resume-analyzer", 0.64, { u: tower.u - m(28), side: -6, height: 13, ...at(tower), fov: 42 }),
  kf("resume-analyzer", 0.8, { u: T5, height: 4, lookU: T6, lookHeight: 1.5, fov: 48 }),
  kf("resume-analyzer", 0.92, drive(T6, 40, 52)),

  // Sector 3: onto the back straight, up and out to the camera bridge, then under it.
  kf("vehicle-counter", 0, drive(T6 + m(45), 50, 54)),
  kf("vehicle-counter", 0.1, drive(T6 + m(95), 70, 56)),
  kf("vehicle-counter", 0.22, drive(bridge.u - m(170), 80, 56)),
  kf("vehicle-counter", 0.38, { u: bridge.u - m(75), side: 3, height: 4.5, ...at(bridge), fov: 48 }),
  kf("vehicle-counter", 0.5, { u: bridge.u - m(45), side: 6, height: 6, ...at(bridge), fov: 44 }),
  kf("vehicle-counter", 0.64, { u: bridge.u - m(30), side: 5, height: 5.5, ...at(bridge), fov: 42 }),
  kf("vehicle-counter", 0.8, drive(bridge.u + m(40), 70, 54, 2)),
  kf("vehicle-counter", 0.93, drive(T7 - m(120), 70, 54)),

  // The pit lane: round turn 7, off the track, then a sideways tracking shot along the garages: the
  // camera faces them square on, eases to a stop at each one (its project's moment) and moves on.
  kf("pit-lane", 0, drive(T7 - m(40), 30, 50)),
  kf("pit-lane", 0.05, drive(T7, 30, 50)),
  kf("pit-lane", 0.11, { u: PIT_LANE.from - m(20), side: -12, height: 3, lookU: PIT_LANE.from + m(40), lookSide: PIT_LANE.side, lookHeight: 3, fov: 50 }),
  kf("pit-lane", 0.19, { u: garages[0].u - m(40), side: pitSide, height: 4.5, lookU: garages[0].u - m(22), lookSide: garages[0].side, lookHeight: 3, fov: 50 }),
  ...garages.flatMap((g, i) => {
    const slot = garageSlot(i, garages.length);
    const face = (du: number) => ({ u: g.u + m(du), side: pitSide, height: 4.5, lookU: g.u + m(du), lookSide: g.side, lookHeight: 3, fov: 50 });
    return [kf("pit-lane", slot, face(-3)), kf("pit-lane", slot + HOLD, face(3))];
  }),
  kf("pit-lane", 0.95, { u: garages[garages.length - 1].u + m(22), side: pitSide - 4, height: 5, ...at(paddock), fov: 48 }),

  // The paddock: up over the last garage's roof to look down on it, then west along the bottom of the
  // lap and round over the final hairpin (the turn follows the track, so it never whips).
  kf("paddock", 0, { u: paddock.u - m(15), side: pitSide - 6, height: 6, ...at(paddock), fov: 46 }),
  kf("paddock", 0.25, { u: paddock.u - m(10), side: -30, height: 9, ...at(paddock), fov: 44 }),
  kf("paddock", 0.5, { u: paddock.u - m(5), side: -38, height: 12, ...at(paddock), fov: 42 }),
  kf("paddock", 0.66, { u: paddock.u, side: -40, height: 13, lookU: paddock.u + m(50), lookSide: -60, lookHeight: 4, fov: 44 }),
  kf("paddock", 0.8, { u: paddock.u + m(30), side: -30, height: 14, lookU: T8 - m(10), lookSide: -10, lookHeight: 4, fov: 46 }),
  kf("paddock", 0.92, { u: T8 - m(25), side: -18, height: 14, lookU: T8 + m(20), lookSide: 0, lookHeight: 4, fov: 48 }),

  // The finish: back down onto the straight, the finish gantry ahead.
  kf("contact", 0, { u: T8 + m(25), height: 10, lookU: finish.u, lookSide: 0, lookHeight: 4, fov: 48 }),
  kf("contact", 0.5, { u: finish.u - m(45), height: 3, lookU: finish.u + m(40), lookSide: 0, lookHeight: 4, fov: 46, focusOn: finish }),
  kf("contact", 1, { u: finish.u - m(25), height: 2.2, lookU: finish.u + m(60), lookSide: 0, lookHeight: 4, fov: 46 }),
];

export const PATH = createPath(KEYFRAMES);
