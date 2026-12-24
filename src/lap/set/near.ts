import { BoxGeometry, type BufferGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { globalT, type StopId } from "../chapters";
import { lap } from "../../content";
import { frameFov, frameShift } from "../framing";
import { PATH } from "../path";
import { HUES } from "./sets";

/* What passes close to the lens, soft, as the camera walks round the car: tyres in a stack, the top of the pit
   wall, a length of catch fence. Each is stood by the shot it is for, along the foot of the frame, so it gives
   the picture a front without ever coming over the words or the car. */

type Kind = "tyres" | "wall" | "fence";
/** `at`: the place in the stop whose shot it is stood by; `x`: across that frame, -1 to 1. */
type Thing = { kind: Kind; at: number; x: number };
/** How far up the frame each may come in any shot it is in (-1: the foot, 0: the middle), half its width, and half its depth. */
const TOP: Record<Kind, number> = { tyres: -0.52, wall: -0.58, fence: -0.54 };
const HALF: Record<Kind, number> = { tyres: 0.33, wall: 0.75, fence: 0.7 };
const DEEP: Record<Kind, number> = { tyres: 0.33, wall: 0.11, fence: 0.02 };

export const NEAR: Partial<Record<StopId, Thing[]>> = {
  "f1-simulator": [
    { kind: "wall", at: 0.17, x: 0.4 },
    { kind: "tyres", at: 0.28, x: 0.4 },
    { kind: "fence", at: 0.39, x: 0.4 },
    { kind: "tyres", at: 0.5, x: 0.4 },
    { kind: "wall", at: 0.61, x: 0.4 },
    { kind: "fence", at: 0.72, x: 0.4 },
    { kind: "tyres", at: 0.83, x: 0.4 },
  ],
  "lap-delta": [
    { kind: "tyres", at: 0.17, x: -0.2 },
    { kind: "wall", at: 0.28, x: -0.2 },
    { kind: "fence", at: 0.39, x: -0.2 },
    { kind: "tyres", at: 0.5, x: -0.2 },
    { kind: "wall", at: 0.61, x: -0.2 },
    { kind: "tyres", at: 0.72, x: -0.2 },
    { kind: "fence", at: 0.83, x: -0.2 },
  ],
  "vehicle-counter": [
    { kind: "fence", at: 0.17, x: 0.3 },
    { kind: "tyres", at: 0.28, x: 0.3 },
    { kind: "wall", at: 0.39, x: 0.3 },
    { kind: "tyres", at: 0.5, x: 0.3 },
    { kind: "fence", at: 0.61, x: 0.3 },
    { kind: "wall", at: 0.72, x: 0.3 },
    { kind: "tyres", at: 0.83, x: 0.3 },
  ],
};
/** How much of the stop each is there for, either side of its shot, and how long it takes to come and go. */
const [STAYS, COMES] = [0.09, 0.05];
/** How far under its place it waits, out of the frame. */
const UNDER = 0.55;
/** How far before the lens they stand, in metres. */
const AWAY = 2.3;

/** Painted, as they are at the edge of a track: every other tyre white, and a line in the section's colour
    along the wall. */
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
    const bar = (r: number, long: number) => new CylinderGeometry(r, r, long, 8);
    const wires: BufferGeometry[] = [bar(0.024, 1.4).rotateZ(Math.PI / 2).translate(0, -0.024, 0)];
    for (let i = 0; i <= 5; i++) wires.push(bar(i % 5 ? 0.011 : 0.026, 1).translate(-0.7 + i * 0.28, -0.5, 0));
    for (let i = 1; i <= 4; i++) wires.push(bar(0.011, 1.4).rotateZ(Math.PI / 2).translate(0, -0.16 * i, 0));
    return [{ geometry: mergeGeometries(wires), paint: "steel" }];
  },
};

type Eye = { camera: PerspectiveCamera; tan: number; aspect: number; aside: number };
/** The shapes of screen it is stood for, from 4:3 to ultrawide. */
const SHAPES_OF_SCREEN = [4 / 3, 1.6, 16 / 9, 2.1, 2.4];
/** The camera at a place in a stop, on one of them. */
function eyeAt(index: number, at: number, aspect = 1.6): Eye {
  const pose = PATH(globalT(index, at));
  const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect);
  camera.position.set(...pose.pos);
  camera.lookAt(...pose.look);
  camera.updateMatrixWorld();
  return { camera, tan: Math.tan((camera.fov * Math.PI) / 360), aspect, aside: frameShift(pose.shift, aspect, 0)[0] };
}
/** The height at which something standing at (x, z) reaches `top` in this frame; undefined when it isn't in it. */
function reaches({ camera, tan, aspect, aside }: Eye, x: number, z: number, top: number): number | undefined {
  const [foot, up] = [new Vector3(x, 0, z).applyMatrix4(camera.matrixWorldInverse), new Vector3(0, 1, 0).transformDirection(camera.matrixWorldInverse)];
  // On the line of sight at `top`: y = -z · top · tan, and both go up evenly with the height.
  const high = -(foot.y + foot.z * top * tan) / (up.y + up.z * top * tan);
  const at = foot.addScaledVector(up, high);
  return at.z < -0.3 && Math.abs(at.x / (-at.z * tan * aspect) + aside) < 1.35 ? high : undefined;
}

/** What stands close in a stop's frames, about its car. `stand`: puts out those whose shots are near this place in
    the stop, the rest under the frame. */
export type Near = { group: Group; stand(local: number): void };

/** Undefined where nothing stands close. */
export function buildNear(stop: StopId): Near | undefined {
  const things = NEAR[stop];
  if (!things) return undefined;
  const group = new Group();
  group.name = "near";
  const line = new MeshBasicMaterial({ name: "set:near-line", color: new Color(...HUES[stop]).multiplyScalar(0.9) });
  const index = lap.stops.findIndex((s) => s.id === stop);
  const made = new Map<Kind, ReturnType<(typeof SHAPES)[Kind]>>();
  const stood: { thing: Group; at: number; high: number }[] = [];
  for (const { kind, at, x } of things) {
    const { camera, tan } = eyeAt(index, at);
    const eyes = SHAPES_OF_SCREEN.flatMap((aspect) => Array.from({ length: 13 }, (_, i) => eyeAt(index, at + (STAYS - 0.6 * COMES) * (i / 6 - 1), aspect)));
    const shape = made.get(kind) ?? SHAPES[kind]();
    made.set(kind, shape);
    const thing = new Group();
    thing.add(...shape.map((part) => new Mesh(part.geometry, part.paint === "line" ? line : PAINTS[part.paint])));
    const turn = Math.atan2(camera.position.x, camera.position.z);
    const place = camera.localToWorld(new Vector3(x * tan * AWAY * 1.6, 0, -AWAY));
    // As high as every shot it is there for allows, at every corner; in the last of them it is on its way down.
    const ends = [-1, 0, 1].flatMap((k) => [-1, 1].map((d) => [k * HALF[kind], d * DEEP[kind]])).map(([a, d]) => [place.x + a * Math.cos(turn) + d * Math.sin(turn), place.z - a * Math.sin(turn) + d * Math.cos(turn)]);
    const high = eyes.flatMap((eye) => ends.flatMap(([ex, ez]) => reaches(eye, ex, ez, TOP[kind]) ?? []));
    thing.position.set(place.x, 0, place.z);
    stood.push({ thing, at, high: Math.min(...high) });
    thing.rotation.y = turn;
    group.add(thing);
  }
  return {
    group,
    stand(local) {
      for (const { thing, at, high } of stood) {
        const k = Math.min(1, Math.max(0, (STAYS - Math.abs(local - at)) / COMES));
        thing.visible = k > 0;
        thing.position.y = high - UNDER * (1 - k * k * (3 - 2 * k));
      }
    },
  };
}
