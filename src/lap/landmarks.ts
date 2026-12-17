import { chapters, lap, more } from "../content";
import type { StopId } from "./chapters";
import { circuit, CORNERS, PIT_LANE, TRACK_WIDTH } from "./circuit";
import type { Vec3 } from "./keyframes";

/** One chapter's place on the lap: a grey box for now, the art later. `u` is its lap position, `side`
    metres right of the centreline, `height` its base above the ground, and `size` metres across the
    track, up, and along it. `label` is the content it stands for. */
export type Landmark = {
  stop: StopId;
  kind: "gantry" | "screen" | "tower" | "bridge" | "garage" | "paddock" | "finish";
  u: number;
  side: number;
  height: number;
  size: Vec3;
  label: string;
};

const metres = (m: number) => m / circuit.length;
const stopLabel = (id: StopId) => lap.stops.find((s) => s.id === id)!.label;
const toolName = (id: StopId) => chapters.find((c) => c.id === id)!.name;
/** Clear of the asphalt by this much, beside the track. */
const OFF = TRACK_WIDTH / 2 + 12;

const turn1 = CORNERS[0];
const firstEsses = CORNERS.findIndex((c) => c.esses) - 1;
const lastEsses = CORNERS.length - 1 - [...CORNERS].reverse().findIndex((c) => c.esses);
const offBackStraight = CORNERS[lastEsses + 1];

const garages: Landmark[] = (() => {
  const span = (PIT_LANE.to - PIT_LANE.from) / more.length;
  return more.map((p, i) => ({
    stop: "pit-lane",
    kind: "garage",
    u: PIT_LANE.from + (i + 0.5) * span,
    side: PIT_LANE.side - 11,
    height: 0,
    size: [14, 6, 20], // a bay 20 m wide, with open ground between bays: one project each
    label: p.title,
  }));
})();

export const LANDMARKS: Landmark[] = [
  // The grid: the start gantry, just past the line.
  { stop: "grid", kind: "gantry", u: 0.01, side: 0, height: 7, size: [TRACK_WIDTH + 8, 1.6, 2], label: stopLabel("grid") },
  // Sector 1: a big screen on the outside of turn 1, facing the braking zone.
  {
    stop: "scam-detection",
    kind: "screen",
    u: turn1.u - metres(90),
    side: -Math.sign(circuit.curvature(turn1.u)) * OFF,
    height: 2.5,
    size: [14, 8, 0.6],
    label: toolName("scam-detection"),
  },
  // Sector 2: a timing tower inside the esses.
  {
    stop: "resume-analyzer",
    kind: "tower",
    u: (CORNERS[firstEsses].u + CORNERS[lastEsses].u) / 2,
    side: OFF + 4,
    height: 0,
    size: [5, 22, 5],
    label: toolName("resume-analyzer"),
  },
  // Sector 2: a screen for the resume analyzer's recording, 30 m past the tower and further from the track,
  // so the reading shot holds both: the tower in the middle, the screen to its right, clear of the text
  // panel on the left and the map in the corner.
  {
    stop: "resume-analyzer",
    kind: "screen",
    u: (CORNERS[firstEsses].u + CORNERS[lastEsses].u) / 2 + metres(30),
    side: OFF + 27,
    height: 2.5,
    size: [14, 8, 0.6],
    label: toolName("resume-analyzer"),
  },
  // Sector 3: a camera bridge over the middle of the back straight.
  {
    stop: "vehicle-counter",
    kind: "bridge",
    u: (CORNERS[lastEsses].u + offBackStraight.u) / 2,
    side: 0,
    height: 6.5,
    size: [TRACK_WIDTH + 10, 1.8, 5],
    label: toolName("vehicle-counter"),
  },
  // The pit lane: a garage per project, in content order.
  ...garages,
  // The paddock: behind the far end of the pits.
  { stop: "paddock", kind: "paddock", u: PIT_LANE.to + metres(10), side: PIT_LANE.side - 50, height: 0, size: [30, 10, 60], label: stopLabel("paddock") },
  // The finish: a gantry just before the line, back on the main straight.
  { stop: "contact", kind: "finish", u: 0.99, side: 0, height: 7, size: [TRACK_WIDTH + 8, 1.6, 2], label: stopLabel("contact") },
];
