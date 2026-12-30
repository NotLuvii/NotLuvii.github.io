import { type Mesh, type Quaternion, Vector3 } from "three";
import type { Vec3 } from "../keyframes";
import { FIRST, LAPS, placeAt, samples, speedAt, STEP } from "./braking";
import { buildWires, type Wire } from "./wires";

/* What each project does, drawn in light on the part of the car that does the same. The parts stay where they belong;
   it is the light that comes to them. */

/** One drawing: `head` is how much of it is drawn, 0–1. `carry`: for one that is not only on the car, what it does as the
    car floats to `at`, turned to `facing`; the others go with it whole. */
export type Drawing = { meshes: Mesh[]; carry?(at: Vector3, facing: Quaternion): void; set(o: { head: number; power: number; close: number }): void };

const quiet = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

/** Lap Delta, on the front wheel: how fast each lap goes on its way into the corner. The road runs along the car, and
    where both have begun to brake stands over the hub. */
const WHEEL: Vec3 = [-0.7, 0.67, 1.55];
/** How they lie before the camera is close: how tall, their foot (m), and how far out from the middle of the tyre. */
const LOW = { tall: 0.36, foot: 0.33, out: -0.24 };
const [PER_STEP, PER_KMH, HUB] = [0.105, 0.0031, 10];
const onWheel = (place: number, speed: number): Vec3 => [WHEEL[0], WHEEL[1] + speed * PER_KMH, WHEEL[2] + (place - HUB) * PER_STEP];
export function braking(hue: Vec3): Drawing & { heat(head: number): number } {
  const last = LAPS[0].speed.length - 1;
  const end = LAPS[0].speed.length;
  const share = (place: number) => place / end;
  const lines: Wire[] = LAPS.map((l) => ({ curve: l.speed.map((v, i) => onWheel(i, v)), color: quiet(l.color as unknown as Vec3, 1), r: 0.0052, from: 0, to: share(last) }));
  // The road under them, a post every 50 m of it.
  const road: Wire[] = [{ line: [onWheel(0, 0), onWheel(last, 0)], color: quiet(hue, 0.7), r: 0.0025, from: 0, to: share(last) }];
  for (let m = Math.ceil(FIRST / 50) * 50; m <= FIRST + last * STEP; m += 50) {
    const place = (m - FIRST) / STEP;
    road.push({ line: [onWheel(place, 0), onWheel(place, 12)], color: quiet(hue, 0.7), r: 0.0025, from: share(place), to: share(place) + 0.01 });
  }
  const drawn = buildWires("drawing:braking", [...lines, ...road]);
  const dots = buildWires("drawing:samples", LAPS.flatMap((l) => samples(l.time).map((p): Wire => ({ dot: onWheel(p, speedAt(l.speed, p)), color: quiet(l.color as unknown as Vec3, 1.1), r: 0.0145, from: 0 }))));
  return {
    meshes: [drawn.mesh, dots.mesh],
    // Close to, they are only as good as the samples they are drawn through.
    set({ head, power, close }) {
      // From further off they lie low on the face of the tyre, under the recording; they rise as the camera comes in.
      for (const { mesh } of [drawn, dots]) {
        mesh.scale.y = LOW.tall + (1 - LOW.tall) * close;
        mesh.position.set(LOW.out * (1 - close), (LOW.foot - WHEEL[1] * LOW.tall) * (1 - close), 0);
      }
      drawn.set(head, power * (1 - 0.72 * close));
      dots.set(1, power * close);
    },
    /** How hot the brakes are where the lines have got to: they shed speed as heat. */
    heat(head) {
      const at = head * end;
      const now = placeAt(LAPS[0].speed.map((_, i) => i), Math.min(at, last));
      const lost = LAPS[0].speed[0] - speedAt(LAPS[0].speed, Math.max(0, now));
      return Math.min(1, Math.max(0, lost / 190)) ** 1.3;
    },
  };
}

/** The vehicle counter's box round what it found, the car: its middle and its size, in metres. */
export const FOUND: { at: Vec3; size: Vec3 } = { at: [0, 0.515, 0.243], size: [1.81, 1.2, 4.63] };

/** The vehicle counter, from the camera on the car: what it takes in, out to the picture of the junction. `corners`: the
    screen's, round its edge from the top left. */
export function view(corners: Vec3[], color: Vec3): Drawing {
  const lens: Vec3 = [0, 1.045, -0.23];
  const edge = (k: number): Vec3[] => corners.map((c) => [0, 1, 2].map((i) => lens[i] + (c[i] - lens[i]) * k) as unknown as Vec3);
  // Its lower edges all the way; the upper ones only at the lens, or they would cross what it sees.
  const start = edge(0.045);
  const wires: Wire[] = corners.map((c, i) => (i < 2 ? { line: [lens, start[i]], color, r: 0.003, from: 0, to: 0.045 } : { line: [lens, c], color, r: 0.003, from: 0, to: 0.96 }));
  for (const k of [0.02, 0.045]) {
    const e = edge(k);
    wires.push({ line: [...e, e[0]], color: quiet(color, 0.7), r: 0.0028, from: k, to: k + 0.12 });
  }
  const w = buildWires("drawing:view", wires, 1.3);
  w.mesh.matrixAutoUpdate = false;
  // Each point goes along with the lens by its share of the way from the screen to it: `near` · point + `rest`.
  const [eye, corner, moved] = [new Vector3(...lens), new Vector3(...corners[0]), new Vector3()];
  const near = new Vector3(...corners[1]).sub(corner).cross(new Vector3(...corners[2]).sub(corner));
  near.divideScalar(near.dot(eye.clone().sub(corner)));
  const rest = -near.dot(corner);
  return {
    meshes: [w.mesh],
    carry(at, facing) {
      const { x, y, z } = moved.copy(eye).applyQuaternion(facing).add(at).sub(eye);
      const { x: a, y: b, z: c } = near;
      w.mesh.matrix.set(1 + x * a, x * b, x * c, x * rest, y * a, 1 + y * b, y * c, y * rest, z * a, z * b, 1 + z * c, z * rest, 0, 0, 0, 1);
      w.mesh.matrixWorldNeedsUpdate = true;
    },
    set: ({ head, power }) => w.set(head, power),
  };
}

/** The scam detector, on the front wing: a light where each warning sign of the sample it reads was found, five of them. */
export const SIGNS: Vec3[] = [[-0.5, 0.31, 2.2], [-0.27, 0.27, 2.28], [0, 0.44, 2.5], [0.27, 0.27, 2.28], [0.5, 0.31, 2.2]];
export function signs(color: Vec3): Drawing {
  const wires = SIGNS.flatMap((at, i): Wire[] => {
    const from = 0.15 + i * 0.16;
    const ring = Array.from({ length: 13 }, (_, k): Vec3 => [at[0] + 0.052 * Math.cos((k * Math.PI) / 6), at[1] + 0.052 * Math.sin((k * Math.PI) / 6), at[2]]);
    return [{ dot: at, color: quiet(color, 1.6), r: 0.014, from }, { line: ring, color, r: 0.0036, from, to: from + 0.1 }];
  });
  const w = buildWires("drawing:signs", wires, 1.5);
  return { meshes: [w.mesh], set: ({ head, power }) => w.set(head, power) };
}

/** Resume Analyzer, on the nose: the frames it has to fit, as the car's own nose has to fit its template. They close on
    it one after another. Each: where along the car, half its width, and its foot and top. */
const FRAMES: [z: number, half: number, foot: number, top: number][] = [[0.95, 0.24, 0.15, 0.65], [1.25, 0.215, 0.18, 0.63], [1.55, 0.2, 0.22, 0.62], [1.85, 0.185, 0.23, 0.57], [2.15, 0.165, 0.23, 0.52]];
export function template(color: Vec3): Drawing {
  const all = FRAMES.map(([z, half, foot, top], i) => {
    const [h, w] = [(top - foot) / 2, half];
    const cut = 0.05;
    const p = ([[-w + cut, -h], [w - cut, -h], [w, -h + cut], [w, h - cut], [w - cut, h], [-w + cut, h], [-w, h - cut], [-w, -h + cut]] as const).map(([x, y]): Vec3 => [x, y, 0]);
    const wires = buildWires(`drawing:frame-${i}`, [{ line: [...p, p[0]], color, r: 0.0042 }], 1.5);
    wires.mesh.position.set(0, (foot + top) / 2, z);
    return wires;
  });
  return {
    meshes: all.map((w) => w.mesh),
    set({ head, power }) {
      all.forEach((w, i) => {
        const k = Math.min(1, Math.max(0, (head - i * 0.14) / 0.4));
        const shut = 1 - (1 - k) ** 3;
        w.mesh.scale.setScalar(1.9 - 0.9 * shut);
        w.set(1, power * Math.min(1, k * 3) * (0.55 + 0.45 * shut));
      });
    },
  };
}

/** StockPredict, on the rear wing: the air comes to it one way, and may leave it many. */
export function ways(color: Vec3): Drawing {
  const wires: Wire[] = [];
  for (const x of [-0.3, 0, 0.3]) {
    wires.push({ curve: [[x, 1.32, 1.1], [x, 1.22, 0.1], [x, 1.08, -0.9], [x, 0.93, -1.5], [x, 0.87, -1.95]], color, r: 0.0055, from: 0, to: 0.45 });
    for (let i = 0; i < 5; i++) {
      const up = (i - 2) / 2;
      const end = new Vector3(x * 1.4, 0.56 + 0.4 * up, -3.75);
      wires.push({ curve: [[x, 0.87, -1.95], [x * 1.05, 0.84 + 0.05 * up, -2.25], [x * 1.2, 0.7 + 0.2 * up, -2.95], end.toArray() as unknown as Vec3], color: quiet(color, 0.8 - 0.5 * Math.abs(up)), r: 0.0042, from: 0.45, to: 1 });
    }
  }
  const w = buildWires("drawing:ways", wires, 1.2);
  return { meshes: [w.mesh], set: ({ head, power }) => w.set(head, power) };
}
