import { lap } from "../../content";
import { globalT } from "../chapters";
import { circuit } from "../circuit";
import type { Vec3 } from "../keyframes";
import { LANDMARKS, type Landmark } from "../landmarks";
import { KEYFRAMES, PATH } from "../path";
import { yaw as along } from "./surface";

/* Which modelled prop stands in for each landmark, and where it stands and faces. Pure: the props load
   later (props.ts); the tests check these positions against the camera's path. */

/** A prop file and the landmarks it stands in for. "track": laid across the track, its local +z along
    the lap. "reader": turned about the vertical so its front (local −z) faces the camera at the moment
    the reader reads about it. */
export type PropSpec = { name: string; file: string; kinds: Landmark["kind"][]; align: "track" | "reader" };

export const PROPS: PropSpec[] = [
  { name: "gantry", file: "gantry.glb", kinds: ["gantry", "finish"], align: "track" },
  { name: "screen", file: "screen.glb", kinds: ["screen"], align: "reader" },
  { name: "tower", file: "tower.glb", kinds: ["tower"], align: "reader" },
  { name: "bridge", file: "bridge.glb", kinds: ["bridge"], align: "track" },
  { name: "garage", file: "garage.glb", kinds: ["garage"], align: "reader" },
  { name: "paddock", file: "paddock.glb", kinds: ["paddock"], align: "reader" },
];

/** The covered car parked in front of the paddock: no landmark of its own. */
export const COVER: PropSpec = { name: "car-cover", file: "car-cover.glb", kinds: [], align: "reader" };

const stops = lap.stops.map((s) => s.id);

/** Where the camera is while the reader reads about a landmark: the middle of its chapter, or for a
    garage, between the two keyframes that hold the camera square on to it. */
function readingCamera(l: Landmark): Vec3 {
  if (l.kind === "garage") {
    const [x, , z] = circuit.at(l.u, l.side, 0);
    const slot = KEYFRAMES.filter((k) => Math.hypot(k.look[0] - x, k.look[2] - z) < 5);
    const mean = (i: number) => slot.reduce((a, k) => a + k.pos[i], 0) / slot.length;
    if (slot.length) return [mean(0), mean(1), mean(2)];
  }
  return PATH(globalT(stops.indexOf(l.stop), 0.5)).pos;
}

/** The turn that points local −z from `from` toward `to`, across the ground. */
const facing = (from: Vec3, to: Vec3) => Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]));

/** Where a landmark's prop stands (on the ground, where its box was) and its turn about the vertical. */
export function place(l: Landmark, align: PropSpec["align"]): { position: Vec3; yaw: number } {
  const [x, , z] = circuit.at(l.u, l.side, 0);
  const position: Vec3 = [x, 0, z];
  return { position, yaw: align === "track" ? along(l.u) : facing(position, readingCamera(l)) };
}

/** The covered car: 12 m in front of the paddock (30 m deep, so 27 m from its middle), its side to the
    paddock's camera. */
export function coverSpot(): { position: Vec3; yaw: number } {
  const paddock = LANDMARKS.find((l) => l.kind === "paddock")!;
  const p = place(paddock, "reader");
  const ahead = 15 + 12;
  const position: Vec3 = [p.position[0] - Math.sin(p.yaw) * ahead, 0, p.position[2] - Math.cos(p.yaw) * ahead];
  return { position, yaw: facing(position, readingCamera(paddock)) };
}
