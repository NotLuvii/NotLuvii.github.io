import { BoxGeometry, type BufferGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { globalT, type StopId } from "../chapters";
import { lap } from "../../content";
import { PATH } from "../path";
import { HUES } from "./sets";

/* What passes close to the lens, soft, as the camera walks round the car: tyres in a stack, the top of the pit
   wall, a length of catch fence. Each is stood by the shot it is for, along the foot of the frame, so it gives
   the picture a front without ever coming over the words or the car. */

type Kind = "tyres" | "wall" | "fence";
/** `at`: the place in the stop whose shot it is stood by; `x`: across that frame, -1 to 1. */
type Thing = { kind: Kind; at: number; x: number };
/** How far up the frame each may come in any shot it is in (-1: the foot, 0: the middle), half its width, and half its depth. */
const TOP: Record<Kind, number> = { tyres: -0.56, wall: -0.66, fence: -0.6 };
const HALF: Record<Kind, number> = { tyres: 0.33, wall: 0.75, fence: 0.7 };
const DEEP: Record<Kind, number> = { tyres: 0.33, wall: 0.11, fence: 0.02 };

export const NEAR: Partial<Record<StopId, Thing[]>> = {
  "f1-simulator": [
    { kind: "wall", at: 0.2, x: 0.45 },
    { kind: "tyres", at: 0.36, x: 0.6 },
    { kind: "fence", at: 0.5, x: 0.55 },
    { kind: "tyres", at: 0.64, x: 0.7 },
    { kind: "wall", at: 0.78, x: 0.55 },
  ],
  "lap-delta": [
    // Only for its second panel: the camera comes down low there, and would see anything stood by the first.
    { kind: "fence", at: 0.6, x: 0.1 },
    { kind: "tyres", at: 0.66, x: -0.3 },
    { kind: "wall", at: 0.8, x: 0 },
  ],
  "vehicle-counter": [
    { kind: "fence", at: 0.2, x: 0.3 },
    { kind: "tyres", at: 0.36, x: 0.3 },
    { kind: "wall", at: 0.5, x: 0.2 },
    { kind: "tyres", at: 0.66, x: 0.4 },
    { kind: "fence", at: 0.8, x: 0.2 },
  ],
};
/** How far before the lens they stand, in metres. */
const AWAY = 2.3;

/** Painted, as they are at the edge of a track: every other tyre white, and a lit line in the section's colour
    along what is made of steel. */
const paint = (name: string, color: number, roughness = 0.6) => new MeshStandardMaterial({ name: `set:near-${name}`, color, roughness, metalness: 0 });
const PAINTS = { black: paint("black", 0x1c1c1f), white: paint("white", 0xb9b6ae), steel: paint("steel", 0x5a5a60, 0.45) };
type Part = { geometry: BufferGeometry; paint: keyof typeof PAINTS | "line" };

/** Each kind's parts, its top at 0 and all of it below. */
const SHAPES: Record<Kind, () => Part[]> = {
  tyres() {
    const profile = [[0.17, -0.13], [0.27, -0.145], [0.315, -0.1], [0.325, 0], [0.315, 0.1], [0.27, 0.145], [0.17, 0.13]].map(([r, y]) => new Vector2(r, y));
    const one = new LatheGeometry(profile, 28);
    const at = (i: number) => one.clone().translate(0.018 * Math.sin(i * 2.4), -0.15 - i * 0.29, 0.014 * Math.cos(i * 1.7));
    return [{ geometry: mergeGeometries([at(1), at(3)]), paint: "white" }, { geometry: mergeGeometries([at(0), at(2)]), paint: "black" }];
  },
  wall: () => [
    { geometry: mergeGeometries([new BoxGeometry(1.5, 0.05, 0.22).translate(0, -0.025, 0), new BoxGeometry(1.5, 1.2, 0.12).translate(0, -0.65, 0)]), paint: "steel" },
    { geometry: new BoxGeometry(1.5, 0.022, 0.012).translate(0, -0.075, 0.068), paint: "line" },
  ],
  fence() {
    const wires: BufferGeometry[] = [];
    for (let i = 0; i <= 7; i++) wires.push(new CylinderGeometry(0.009, 0.009, 1, 6).translate(-0.7 + i * 0.2, -0.5, 0));
    for (let i = 1; i <= 4; i++) wires.push(new CylinderGeometry(0.009, 0.009, 1.4, 6).rotateZ(Math.PI / 2).translate(0, -0.2 * i, 0));
    return [{ geometry: mergeGeometries(wires), paint: "steel" }, { geometry: new CylinderGeometry(0.016, 0.016, 1.4, 8).rotateZ(Math.PI / 2).translate(0, -0.016, 0), paint: "line" }];
  },
};

type Eye = { camera: PerspectiveCamera; tan: number };
/** The camera at a place in a stop, as wide screens have it. */
function eyeAt(index: number, at: number): Eye {
  const pose = PATH(globalT(index, at));
  const camera = new PerspectiveCamera(pose.fov, 1.6);
  camera.position.set(...pose.pos);
  camera.lookAt(...pose.look);
  camera.updateMatrixWorld();
  return { camera, tan: Math.tan((pose.fov * Math.PI) / 360) };
}
/** The height at which something standing at (x, z) reaches `top` in this frame; undefined when it isn't in it. */
function reaches({ camera, tan }: Eye, x: number, z: number, top: number): number | undefined {
  const [foot, up] = [new Vector3(x, 0, z).applyMatrix4(camera.matrixWorldInverse), new Vector3(0, 1, 0).transformDirection(camera.matrixWorldInverse)];
  // On the line of sight at `top`: y = -z · top · tan, and both go up evenly with the height.
  const high = -(foot.y + foot.z * top * tan) / (up.y + up.z * top * tan);
  const at = foot.addScaledVector(up, high);
  return at.z < -0.3 && Math.abs(at.x / (-at.z * tan * 1.6)) < 1.35 ? high : undefined;
}

/** What stands close in a stop's frames, about its car; undefined where nothing does. */
export function buildNear(stop: StopId): Group | undefined {
  const things = NEAR[stop];
  if (!things) return undefined;
  const group = new Group();
  group.name = "near";
  const line = new MeshBasicMaterial({ name: "set:near-line", color: new Color(...HUES[stop]).multiplyScalar(3) });
  const index = lap.stops.findIndex((s) => s.id === stop);
  const made = new Map<Kind, ReturnType<(typeof SHAPES)[Kind]>>();
  const eyes = Array.from({ length: 36 }, (_, i) => eyeAt(index, 0.15 + (0.7 * i) / 35));
  for (const { kind, at, x } of things) {
    const { camera, tan } = eyeAt(index, at);
    const shape = made.get(kind) ?? SHAPES[kind]();
    made.set(kind, shape);
    const thing = new Group();
    thing.add(...shape.map((part) => new Mesh(part.geometry, part.paint === "line" ? line : PAINTS[part.paint])));
    const turn = Math.atan2(camera.position.x, camera.position.z);
    const place = camera.localToWorld(new Vector3(x * tan * AWAY * 1.6, 0, -AWAY));
    // As high as every shot it is in allows, at every corner.
    const ends = [-1, 0, 1].flatMap((k) => [-1, 1].map((d) => [k * HALF[kind], d * DEEP[kind]])).map(([a, d]) => [place.x + a * Math.cos(turn) + d * Math.sin(turn), place.z - a * Math.sin(turn) + d * Math.cos(turn)]);
    const high = eyes.flatMap((eye) => ends.flatMap(([ex, ez]) => reaches(eye, ex, ez, TOP[kind]) ?? []));
    thing.position.set(place.x, Math.min(...high), place.z);
    thing.rotation.y = turn;
    group.add(thing);
  }
  return group;
}
