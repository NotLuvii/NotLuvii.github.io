import { BoxGeometry, type CanvasTexture, Color, CylinderGeometry, EdgesGeometry, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, ShaderMaterial, TorusGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lap } from "../../content";
import { BEATS, SPANS, type StopId } from "../chapters";
import { dissolve } from "./air";
import { projectAt } from "../projects";
import type { Vec3 } from "../keyframes";
import { PIT } from "../path";
import { ledPanel, panelTexture } from "./led";
import { buildTrails, type Trails } from "./trails";
import { beside, HUES, lightsLit, lowered, screenUp } from "./sets";
import { ROW, ROWS } from "./tower";

/* What stands on each set besides the car. Everything is close, and lit; nothing is there to fill space. */

/** Where a set is in its chapter: `into` screens past its start, `left` before its end (either is below 0 while
    the car is still on its way there, or gone). `lit`: the finish's lamps, 0–5 (launch.ts). */
export type Moment = { local: number; into: number; left: number; time: number; started: number; lit: number };
export type SetProps = { group: Group; trails?: Trails; update(m: Moment): void };

const METAL = new MeshStandardMaterial({ name: "set:metal", color: 0x17171a, roughness: 0.42, metalness: 0.7 });
/** Painted matt: what stands by a strong lamp, and would only catch it as a smear. */
const MATT = new MeshStandardMaterial({ name: "set:matt", color: 0x0b0b0d, roughness: 0.95, metalness: 0 });
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const color = (stop: StopId) => new Color(...HUES[stop]);

function box(size: Vec3, at: Vec3, m = METAL): Mesh {
  const b = new Mesh(new BoxGeometry(...size), m);
  b.position.set(...at);
  return b;
}
function pole(from: Vec3, to: Vec3, r: number, m = METAL): Mesh {
  const a = new Vector3(...from);
  const d = new Vector3(...to).sub(a);
  const c = new Mesh(new CylinderGeometry(r, r, d.length(), 12), m);
  c.position.copy(a).addScaledVector(d, 0.5);
  c.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
  return c;
}
function put(o: Object3D, at: Vec3, turn: number, tilt = 0): Object3D {
  o.position.set(...at);
  o.rotation.set(tilt, turn, 0, "YXZ");
  return o;
}

/** Makes one mesh of all a group's own meshes that share a material and stand still, so that a set is a few
    draws, not one a strut. Named ones are left: something else looks for them. */
function fuse(group: Group): Group {
  const by = new Map<Material, Mesh[]>();
  for (const o of group.children) {
    if (!(o instanceof Mesh) || o instanceof InstancedMesh || o.name) continue;
    by.set(o.material as Material, [...(by.get(o.material as Material) ?? []), o]);
  }
  for (const [material, meshes] of by) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((m) => (m.updateMatrix(), m.geometry.clone().applyMatrix4(m.matrix)));
    const one = new Mesh(mergeGeometries(parts), material);
    group.remove(...meshes);
    group.add(one);
  }
  return group;
}

/** A start light's face: rows of small red lamps behind a lens, brightest at its middle. */
function lampFace(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  x.fillStyle = "#3a3a3a";
  x.fillRect(0, 0, 128, 128);
  for (let r = 0; r < 11; r++)
    for (let q = 0; q < 11; q++) {
      const [px, py] = [q * 12 + 4 + (r % 2) * 6, r * 12 + 4];
      const far = Math.hypot(px - 64, py - 64) / 64;
      const v = Math.round(255 * Math.max(0.35, 1 - 0.55 * far * far));
      x.fillStyle = `rgb(${v},${v},${v})`;
      x.beginPath();
      x.arc(px, py, 4.6, 0, Math.PI * 2);
      x.fill();
    }
  return panelTexture(c, "start-light");
}

/** The five start lights on their gantry: each a black box of four lamps in two rows. `light` sets how many are on.
    `across`: the middle one's place, and `step`, from one to the next. */
function startLights(group: Group, across = 0, step = 0.78): (n: number) => void {
  const Z = -1.75;
  const lens = new CylinderGeometry(0.115, 0.115, 0.05, 32).rotateX(Math.PI / 2);
  const hood = new CylinderGeometry(0.135, 0.135, 0.16, 32, 1, true, -Math.PI / 2 - 0.35, Math.PI + 0.7).rotateX(Math.PI / 2);
  const hoods = MATT.clone();
  const face = lampFace();
  hoods.side = 2;
  const lamps: MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const x = across + (i - 2) * step;
    group.add(box([0.62, 1.12, 0.16], [x, 1.98, Z], MATT));
    const m = new MeshBasicMaterial({ name: "set:lamp", map: face });
    lamps.push(m);
    for (const [dx, dy] of [[-0.14, 0.3], [0.14, 0.3], [-0.14, -0.1], [0.14, -0.1]]) {
      const l = new Mesh(lens, m);
      l.position.set(x + dx, 1.98 + dy, Z + 0.09);
      const h = new Mesh(hood, hoods);
      h.position.set(x + dx, 1.98 + dy, Z + 0.15);
      group.add(l, h);
    }
  }
  // The gantry they hang from.
  for (const y of [2.72, 2.98]) for (const z of [Z - 0.12, Z + 0.12]) group.add(pole([-3.4, y, z], [3.4, y, z], 0.025));
  for (let i = 0; i <= 16; i++) {
    const x = -3.4 + i * 0.425;
    for (const z of [Z - 0.12, Z + 0.12]) group.add(pole([x, 2.72, z], [x + (i % 2 ? -0.425 : 0.425) * (i === 16 ? 0 : 1), 2.98, z], 0.012));
  }
  for (const x of [-3.4, 3.4]) group.add(box([0.16, 3, 0.3], [x, 1.5, Z]));
  const lit = new Color(8, 0.42, 0.07);
  const off = new Color(0.05, 0.004, 0.003);
  return (n) => lamps.forEach((m, i) => m.color.copy(i < n ? lit : off));
}

/** The grid: the car under the start lights. */
function grid(): SetProps {
  const group = new Group();
  const light = startLights(group);
  const trails = buildTrails([[-1.5, 0.16, -9], [-1.3, 0.12, -2], [-1.32, 0.1, 1.2], [-0.95, 0.12, 3.4], [-0.2, 0.3, 6.5]]);
  group.add(trails.group);
  return { group, trails, update: ({ local, started }) => light(lightsLit(local, started)) };
}

/** A screen hung over the road by two rods. The car drives in under it, and it comes down once the car has
    stopped: `down` sets how far, 0–1. */
function hung(panel: { group: Group }, w: number, h: number, at: Vec3, turn: number, tilt = 0): (down: number) => void {
  put(panel.group, at, turn, tilt);
  for (const x of [-0.36 * w, 0.36 * w]) panel.group.add(pole([x, h / 2, -0.08], [x, h / 2 + 7, -0.08], 0.022));
  return (down) => {
    panel.group.position.y = at[1] + LIFT * (1 - down);
  };
}
/** How far up it waits: out of the frame. */
const LIFT = 4.8;
/** How long a tool's first panel is, in screens: its part comes forward after that one (choreography.ts). */
const SHARE = SPANS["f1-simulator"] / BEATS["f1-simulator"];
/** Where a tool's screen hangs: beyond the car from a camera `turn` degrees round from its nose, facing it, over
    the car's own line in the picture. `far` metres beyond, `aside` to the right of it as the camera sees it, and
    its middle `high` over the ground. */
function beyond(turn: number, far: number, aside = 0, high = 1.75): { at: Vec3; turn: number } {
  const a = (turn * Math.PI) / 180;
  return { at: [-far * Math.sin(a) + aside * Math.cos(a), high, -far * Math.cos(a) - aside * Math.sin(a)], turn: a };
}

/** The race on a wall of lamps beside the car whose seat is empty. */
function race(): SetProps {
  const group = new Group();
  const wall = ledPanel(4.3, 2.69, color("f1-simulator"), "screen:f1-simulator", { power: 1.2, pitch: 0.011 });
  const place = beyond(180, 5.9);
  const down = hung(wall, 4.3, 2.69, place.at, place.turn);
  group.add(wall.group);
  const trails = buildTrails([[-7, 0.2, -4.6], [-2.6, 0.14, -1.7], [-1.35, 0.1, 0.8], [-1.6, 0.12, 2.6], [-3.4, 0.4, 5.5]]);
  group.add(trails.group);
  return { group, trails, update: ({ into, left }) => down(beside(into, left, SHARE)) };
}

/** The two laps on the main screen, and the timing tower beside it: who gains in each part of the lap. */
function delta(): SetProps {
  const group = new Group();
  const hue = color("lap-delta");
  const main = ledPanel(3.4, 2.125, hue, "screen:lap-delta", { power: 1.15, pitch: 0.008 });
  const place = beyond(40, 3.4, 0.35, 1.9);
  const down = hung(main, 3.4, 2.125, place.at, place.turn);
  group.add(main.group);
  // The tower: a row for each part of the lap, top down. It hangs beside the screen, and comes and goes with it.
  const tower = new Group();
  tower.name = "tower";
  const row = new PlaneGeometry(...ROW);
  const uv = row.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const step = ROW[1] + 0.035;
  tower.add(box([ROW[0] + 0.1, ROWS * step + 0.08, 0.12], [0, 0.32 + (ROWS * step) / 2, -0.07], MATT), pole([0, 0.3 + ROWS * step, -0.07], [0, 8, -0.07], 0.022));
  for (let i = 0; i < ROWS; i++) {
    const r = new Mesh(row, new MeshBasicMaterial({ color: 0x020408 }));
    r.name = `tower-row-${i}`;
    r.position.set(0, 0.32 + (ROWS - i - 0.5) * step, 0);
    tower.add(r);
  }
  const by = beyond(40, 5.4, -3.5);
  const TALL = 0.74;
  put(tower, [by.at[0], TALL, by.at[2]], by.turn);
  group.add(tower);
  const trails = buildTrails([[7, 0.25, -5], [2.7, 0.14, -1.6], [1.35, 0.1, 0.6], [1.5, 0.12, 2.4], [3.2, 0.5, 5.4]]);
  group.add(trails.group);
  // Where the wheel belongs: a ring of light at its bare hub.
  const ring = new Mesh(new TorusGeometry(0.33, 0.007, 8, 72).rotateY(Math.PI / 2), new MeshBasicMaterial({ name: "set:ring", color: hue.clone().multiplyScalar(5), transparent: true }));
  ring.name = "ring";
  ring.position.set(0.86, 0.302, 1.553);
  group.add(ring);
  return {
    group,
    trails,
    update({ into, left }) {
      const there = beside(into, left, SHARE);
      down(there);
      tower.position.y = TALL + LIFT * (1 - there);
      const on = clamp01((into - SHARE) / 0.2) * clamp01((left - 0.62) / 0.1);
      ring.visible = on > 0;
      (ring.material as MeshBasicMaterial).opacity = on;
    },
  };
}

/** The security camera is made for a wall: its arm ends in a plate, this far behind its middle and between these
    heights (in the model's metres). It is clamped to a pole there instead, with its plate against it. */
const PLATE = { back: 0.3035, low: -0.025, high: 0.06 };
export const CCTV = (() => {
  const [at, turn, scale, pole]: [Vec3, number, number, number] = [[-1.86, 2.66, 2.86], 2.75, 1.55, 0.03];
  const back = PLATE.back * scale + pole;
  return {
    at,
    turn,
    scale,
    /** How far its head looks down, about the joint on its arm; the arm stays level. */
    down: 0.3,
    joint: [0, 0.108, -0.035] as Vec3,
    pole,
    foot: [at[0] - back * Math.sin(turn), at[1], at[2] - back * Math.cos(turn)] as Vec3,
    /** The heights of the two bands that hold the plate. */
    plate: [PLATE.low + 0.014, PLATE.high - 0.014].map((y) => at[1] + y * scale),
  };
})();

/** Under the camera: the tool on the big screen, with the junction it watched, and the car with its box, as the tool draws it. */
function traffic(): SetProps {
  const group = new Group();
  const hue = color("vehicle-counter");
  const wall = ledPanel(4.15, 2.594, hue, "screen:vehicle-counter", { power: 0.85, pitch: 0.011 });
  const place = beyond(-41, 4.9, -0.55);
  const down = hung(wall, 4.15, 2.594, place.at, place.turn);
  group.add(wall.group);
  // The pole the camera is clamped to; its model goes there when it comes.
  const post = new Group();
  post.name = "camera-mount";
  const { at, turn, foot, plate } = CCTV;
  put(post, at, turn);
  group.add(post, pole([foot[0], at[1] - 0.16, foot[2]], [foot[0], 4.6, foot[2]], CCTV.pole));
  for (const y of plate) group.add(pole([foot[0], y - 0.012, foot[2]], [foot[0], y + 0.012, foot[2]], CCTV.pole + 0.009));
  // The box round the car: twelve bars.
  const mark = new Group();
  mark.name = "mark";
  const [w, h, l] = [2.05, 1.24, 4.85];
  const bar = new MeshBasicMaterial({ name: "set:mark", color: new Color(...HUES["vehicle-counter"]).multiplyScalar(3) });
  const edges = new EdgesGeometry(new BoxGeometry(w, h, l)).getAttribute("position");
  const bars = new InstancedMesh(new BoxGeometry(1, 1, 1), bar, edges.count / 2);
  const m = new Matrix4();
  for (let i = 0; i < edges.count; i += 2) {
    const a = new Vector3().fromBufferAttribute(edges, i);
    const b = new Vector3().fromBufferAttribute(edges, i + 1);
    const d = b.clone().sub(a);
    const s = new Vector3(Math.abs(d.x) + 0.01, Math.abs(d.y) + 0.01, Math.abs(d.z) + 0.01);
    bars.setMatrixAt(i / 2, m.compose(a.add(b).multiplyScalar(0.5), new Quaternion(), s));
  }
  bars.position.y = h / 2 + 0.01;
  bars.frustumCulled = false;
  mark.add(bars);
  group.add(mark);
  const trails = buildTrails([[1.9, 0.14, -9], [1.75, 0.12, -3], [1.7, 0.1, 1], [1.8, 0.12, 4], [2, 0.3, 8]]);
  group.add(trails.group);
  return {
    group,
    trails,
    update({ into, left }) {
      down(beside(into, left, SHARE));
      mark.position.z = -0.12;
      // It takes the tool a moment to find it: the box closes on the car, and goes as the
      // camera swings in close.
      const found = clamp01((into - 0.5) / 0.34) * clamp01((SHARE + 0.1 - into) / 0.2);
      mark.visible = found > 0;
      mark.scale.setScalar(1.35 - 0.35 * (1 - (1 - found) ** 3));
    },
  };
}

/** The pit lane's one screen, which goes up as a project's panel ends and comes down again for the next, beyond
    the part of the car that its shot looks past. */
const SCREEN: [number, number] = [3.5, 2.1875];
/** How far beyond that part it hangs, in metres, and how high: over the car, or clear of its tail. */
const BEYOND: { far: number; y: number }[] = [
  { far: 4.7, y: 1.72 },
  { far: 4.8, y: 1.72 },
  { far: 2.9, y: 1.6 },
];
function pits(): SetProps {
  const group = new Group();
  const panel = ledPanel(...SCREEN, color("pit-lane"), "screen:pit-lane", { power: 0.5, pitch: 0.0085 });
  const places = PIT.map((shot, k) => {
    const cam = new Vector3(...shot.pos);
    const out = new Vector3(...shot.look).sub(cam).setY(0).normalize();
    const at = new Vector3(...shot.look).addScaledVector(out, BEYOND[k].far).setY(BEYOND[k].y);
    return { at, turn: Math.atan2(-out.x, -out.z) + 0.16 * shot.shift };
  });
  const down = hung(panel, ...SCREEN, [0, 0, 0], 0);
  group.add(panel.group);
  const trails = buildTrails([[-8, 0.2, 3], [-2.6, 0.12, 2.6], [-1.3, 0.1, 0.2], [-1.4, 0.1, -2.4], [0.6, 0.12, -3.7], [6, 0.3, -5.2]]);
  group.add(trails.group);
  const n = BEATS["pit-lane"];
  return {
    group,
    trails,
    update({ local, into, left }) {
      const k = projectAt(local, n);
      const { at, turn } = places[k];
      down(1);
      panel.group.position.set(at.x, at.y + 3.4 * (1 - Math.min(screenUp(k, local * n, n), lowered(into, left))), at.z);
      panel.group.rotation.y = turn;
    },
  };
}

/** The finish: the car under the lights again, lit one by one as the visitor scrolls (launch.ts). */
function finish(): SetProps {
  const group = new Group();
  // All five in a phone's narrow frame, seen from the car's side.
  const light = startLights(group, 0.42, 0.7);
  return { group, update: ({ lit }) => light(lit) };
}

function build(stop: StopId): SetProps {
  if (stop === "grid") return grid();
  if (stop === "f1-simulator") return race();
  if (stop === "lap-delta") return delta();
  if (stop === "vehicle-counter") return traffic();
  if (stop === "pit-lane") return pits();
  if (stop === "contact") return finish();
  return { group: new Group(), update() {} };
}

export function buildSet(stop: StopId): SetProps {
  const set = build(stop);
  fuse(set.group);
  set.group.traverse((o) => {
    if (o instanceof Mesh && (o.material instanceof MeshStandardMaterial || o.material instanceof MeshBasicMaterial)) dissolve(o.material);
  });
  return set;
}

/** The gantry over each chapter line: the car passes under it at full speed, and the colour turns. Its board
    says where the road goes. */
export type Gate = { group: Group; set(o: { z: number | undefined; solid: number; to: StopId; turn: number; from: Vec3; hue: Vec3 }): void; paint(): void };
export function buildGate(): Gate {
  const group = new Group();
  group.name = "gate";
  const [W, H] = [8.6, 4.1];
  for (const x of [-W / 2, W / 2]) group.add(box([0.34, H + 0.5, 0.5], [x, (H + 0.5) / 2, 0], MATT));
  for (const y of [H - 0.28, H + 0.42]) for (const z of [-0.22, 0.22]) group.add(pole([-W / 2, y, z], [W / 2, y, z], 0.04));
  for (let i = 0; i < 20; i++) {
    const x = -W / 2 + (i * W) / 20;
    for (const z of [-0.22, 0.22]) group.add(pole([x, i % 2 ? H - 0.28 : H + 0.42, z], [x + W / 20, i % 2 ? H + 0.42 : H - 0.28, z], 0.018));
  }
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [1024, 128];
  const picture = panelTexture(canvas, "gate");
  const strip = new MeshBasicMaterial({ name: "set:gate" });
  for (const side of [1, -1]) {
    const board = ledPanel(5.2, 0.65, new Color(1, 1, 1), "gate-board", { power: 1.6, pitch: 0.02 });
    board.face.material.uniforms.map.value = picture;
    put(board.group, [0, H + 0.07, side * 0.3], side > 0 ? 0 : Math.PI);
    group.add(board.group);
  }
  // A line of light round its inside, posts and beam.
  for (const x of [-W / 2 + 0.2, W / 2 - 0.2]) group.add(box([0.05, H - 0.3, 0.12], [x, (H - 0.3) / 2, 0], strip as unknown as MeshStandardMaterial));
  group.add(box([W - 0.4, 0.05, 0.12], [0, H - 0.34, 0], strip as unknown as MeshStandardMaterial));
  fuse(group);
  // Its materials are its own, so that it alone comes and goes.
  const own = new Map<Material, Material>();
  const boards: ShaderMaterial[] = [];
  group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (o.material instanceof ShaderMaterial) boards.push(o.material);
    else {
      if (!own.has(o.material)) own.set(o.material, dissolve(o.material === strip ? strip : o.material.clone()));
      o.material = own.get(o.material);
    }
  });
  group.visible = false;
  let shown: StopId | undefined;
  const paint = () => {
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#050506";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = "#f4f1ea";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `800 92px "Archivo Variable", sans-serif`;
    c.fillText(lap.stops.find((s) => s.id === shown)?.label ?? "", canvas.width / 2, canvas.height / 2 + 6);
    picture.needsUpdate = true;
  };
  return {
    group,
    paint,
    set({ z, solid, to, turn, from, hue }) {
      group.visible = z !== undefined && solid > 0;
      if (z === undefined || solid <= 0) return;
      for (const m of own.values()) m.opacity = solid;
      for (const m of boards) m.uniforms.uSolid.value = solid;
      group.position.z = z;
      strip.color.setRGB(from[0] + (hue[0] - from[0]) * turn, from[1] + (hue[1] - from[1]) * turn, from[2] + (hue[2] - from[2]) * turn).multiplyScalar(4);
      if (to !== shown) {
        shown = to;
        paint();
      }
    },
  };
}
