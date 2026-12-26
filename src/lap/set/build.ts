import { BoxGeometry, type CanvasTexture, Color, CylinderGeometry, EdgesGeometry, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, ShaderMaterial, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lap } from "../../content";
import { PANEL, panelFrom, type StopId } from "../chapters";
import { pit } from "../../content";
import { dissolve } from "./air";
import type { Vec3 } from "../keyframes";
import { PARTS, PIT } from "../path";
import { projectAt } from "../projects";
import { pitRead, READING } from "../screens";
import { braking, type Drawing, signs, template, view, ways } from "./evidence";
import { ledPanel, panelTexture } from "./led";
import { beside, during, HUES, lightsLit, lowered } from "./sets";
import { ROW, ROWS } from "./tower";

/* What stands on each set besides the car. Everything is close, and lit; nothing is there to fill space. */

/** Where a set is in its chapter: `into` screens past its start, `left` before its end (either is below 0 while
    the car is still on its way there, or gone). `lit`: the finish's lamps, 0–5 (launch.ts). `wide`: whether the
    screen is wide enough for a set's own screen to stand beside the part, not behind it. */
export type Moment = { local: number; into: number; left: number; time: number; started: number; lit: number; wide: boolean };
/** `heat`: how hot the front brakes are there, 0–1. `hush`: how far the light along the car gives way to what is drawn
    on it, 0–1. `head`: how much of the project's drawing is drawn, 0–1. */
export type SetProps = { group: Group; head?(m: Moment): number; heat?(m: Moment): number; hush?(m: Moment): number; update(m: Moment): void };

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
    They stand ahead of the car, and face it. */
function startLights(into: Group, Z: number, across: number, step = 0.78): (n: number) => void {
  // Built facing +z, and turned about to look back at the car.
  const group = new Group();
  group.rotation.y = Math.PI;
  into.add(group);
  const lens = new CylinderGeometry(0.115, 0.115, 0.05, 32).rotateX(Math.PI / 2);
  const hood = new CylinderGeometry(0.135, 0.135, 0.16, 32, 1, true, -Math.PI / 2 - 0.35, Math.PI + 0.7).rotateX(Math.PI / 2);
  const hoods = MATT.clone();
  const face = lampFace();
  hoods.side = 2;
  const lamps: MeshBasicMaterial[] = [];
  const HIGH = 2.35;
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * step;
    group.add(box([0.62, 1.12, 0.16], [x, HIGH, 0], MATT));
    const m = new MeshBasicMaterial({ name: "set:lamp", map: face });
    lamps.push(m);
    for (const [dx, dy] of [[-0.14, 0.3], [0.14, 0.3], [-0.14, -0.1], [0.14, -0.1]]) {
      const l = new Mesh(lens, m);
      l.position.set(x + dx, HIGH + dy, 0.09);
      const h = new Mesh(hood, hoods);
      h.position.set(x + dx, HIGH + dy, 0.15);
      group.add(l, h);
    }
  }
  // The gantry they hang from.
  for (const y of [HIGH + 0.74, HIGH + 1]) for (const z of [-0.12, 0.12]) group.add(pole([-3.4, y, z], [3.4, y, z], 0.025));
  for (let i = 0; i <= 16; i++) {
    const x = -3.4 + i * 0.425;
    for (const z of [-0.12, 0.12]) group.add(pole([x, HIGH + 0.74, z], [x + (i % 2 ? -0.425 : 0.425) * (i === 16 ? 0 : 1), HIGH + 1, z], 0.012));
  }
  for (const x of [-3.4, 3.4]) group.add(box([0.16, HIGH + 1.02, 0.3], [x, HIGH / 2 + 0.51, 0]));
  fuse(group);
  group.position.set(-across, 0, Z);
  const lit = new Color(8, 0.42, 0.07);
  const off = new Color(0.05, 0.004, 0.003);
  // From the car's side the first is the leftmost: turned about, the last built.
  return (n) => lamps.forEach((m, i) => m.color.copy(i < n ? lit : off));
}

/** The grid: the car under the start lights. */
function grid(): SetProps {
  const group = new Group();
  const light = startLights(group, 5.2, -0.6);
  return { group, update: ({ local, started }) => light(lightsLit(local, started)) };
}

/** A screen hung over the road by two rods. The car drives in under it, and it comes down once the car has
    stopped: `down` sets how far, 0–1. */
function hung(panel: { group: Group }, w: number, h: number, at: Vec3, turn: number, tilt = 0): (down: number) => void {
  put(panel.group, at, turn, tilt);
  for (const x of [-0.36 * w, 0.36 * w]) panel.group.add(pole([x, h / 2, -0.08], [x, h / 2 + 7, -0.08], 0.022));
  return (down) => {
    panel.group.position.y = at[1] + LIFT * (1 - down);
    panel.group.visible = down > 0;
  };
}
/** How far up it waits: out of the frame. */
const LIFT = 4.8;
/** Where a set's screen hangs, seen from one of the camera's places close to a part: `far` metres beyond what it looks at,
    `aside` to the right of it, and its middle `high` over the ground. It faces the camera. On a narrow screen it hangs
    right behind the part, and higher. */
type Hang = { far: number; aside: number; high: number };
function spot(shot: { pos: Vec3; look: Vec3 }, { far, aside, high }: Hang): { at: Vec3; turn: number } {
  const cam = new Vector3(...shot.pos);
  const out = new Vector3(...shot.look).sub(cam).setY(0).normalize();
  const at = new Vector3(...shot.look).addScaledVector(out, far).add(new Vector3(-out.z, 0, out.x).multiplyScalar(aside)).setY(high);
  return { at: [at.x, at.y, at.z], turn: Math.atan2(cam.x - at.x, cam.z - at.z) };
}
/** A screen that hangs in one place on a wide screen and in another on a narrow one. */
function placed(panel: { group: Group }, w: number, h: number, shot: { pos: Vec3; look: Vec3 }, wide: Hang, narrow: Hang): (down: number, isWide: boolean) => void {
  const places = [spot(shot, narrow), spot(shot, wide)];
  const down = hung(panel, w, h, places[1].at, places[1].turn);
  return (by, isWide) => {
    const { at, turn } = places[Number(isWide)];
    down(by);
    panel.group.position.set(at[0], at[1] + LIFT * (1 - by), at[2]);
    // Out of the frame, it is out of the floor's too.
    panel.group.visible = by > 0;
    panel.group.rotation.y = turn;
  };
}
/** How much of a sector's drawing is drawn, with its recording: from the camera's swing to the part. */
const played = (local: number, stop: keyof typeof READING) => clamp01((local - READING[stop][0] + 0.02) / (READING[stop][1] - READING[stop][0]));

/** The race, on a wall of lamps ahead of the driver. */
function race(): SetProps {
  const group = new Group();
  const wall = ledPanel(4.3, 2.69, color("f1-simulator"), "screen:f1-simulator", { power: 1.1, pitch: 0.011 });
  const hang = placed(wall, 4.3, 2.69, PARTS["f1-simulator"], { far: 4.4, aside: 0.9, high: 1.62 }, { far: 4.6, aside: 0, high: 2.2 });
  group.add(wall.group);
  return { group, head: ({ local }) => played(local, "f1-simulator"), update: ({ into, left, wide }) => hang(beside(into, left, PANEL), wide) };
}

/** The two laps on the front wheel, as their speeds into a corner, and on the screen beyond; then the timing tower: who
    gains in each part of the lap, and where it is too close to call. */
function delta(): SetProps {
  const group = new Group();
  const hue = color("lap-delta");
  const main = ledPanel(3.4, 2.125, hue, "screen:lap-delta", { power: 1, pitch: 0.008 });
  const shot = PARTS["lap-delta"];
  const hang = placed(main, 3.4, 2.125, shot, { far: 4.6, aside: 2.15, high: 2.0 }, { far: 4.4, aside: 0, high: 2.4 });
  group.add(main.group);
  // The tower: a row for each part of the lap, top down.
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
  const by = spot({ pos: [-2.5, 1.35, 1.0], look: [-0.7, 1.0, 1.95] }, { far: 4.2, aside: 2.7, high: 0 });
  put(tower, by.at, by.turn);
  group.add(tower);
  const laps = braking(HUES["lap-delta"]);
  group.add(...laps.meshes);
  const head = ({ local }: Moment) => played(local, "lap-delta");
  /** The third panel: the lines from close to, and the tower. */
  const close = (m: Moment) => during(m.into, 2 * PANEL, m.left);
  return {
    group,
    head,
    heat: (m) => laps.heat(head(m)) * during(m.into, PANEL, m.left),
    update(m) {
      hang(beside(m.into, m.left, PANEL) * (1 - close(m)), m.wide);
      tower.position.y = LIFT * (1 - close(m));
      laps.set({ head: head(m), power: during(m.into, PANEL, m.left), close: close(m) });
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
  const shot = PARTS["vehicle-counter"];
  const [beside_, behind]: Hang[] = [{ far: 5.6, aside: 1.3, high: 1.75 }, { far: 5.6, aside: 0, high: 2.3 }];
  const hang = placed(wall, 4.15, 2.594, shot, beside_, behind);
  group.add(wall.group);
  // What the camera on the car takes in: out to the screen, wherever it hangs.
  const views = [behind, beside_].map((h) => {
    const { at, turn } = spot(shot, h);
    const v = view(([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([x, y]): Vec3 => [at[0] + 2.1 * x * Math.cos(turn), at[1] + 1.32 * y, at[2] - 2.1 * x * Math.sin(turn)]), HUES["vehicle-counter"]);
    group.add(...v.meshes);
    return v;
  });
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
  return {
    group,
    head: ({ local }) => played(local, "vehicle-counter"),
    update({ into, left, wide }) {
      hang(beside(into, left, PANEL), wide);
      views.forEach((v, i) => v.set({ head: clamp01((into - PANEL + 0.05) / 0.4) * (1 - 0.95 * during(into, 2 * PANEL, left)), power: i === Number(wide) ? during(into, PANEL, left) : 0, close: 0 }));
      mark.position.z = -0.12;
      // It takes the tool a moment to find it: the box closes on the car, and goes as the
      // camera swings in close.
      const found = clamp01((into - 0.5) / 0.34) * clamp01((PANEL + 0.05 - into) / 0.1);
      mark.visible = found > 0;
      mark.scale.setScalar(1.35 - 0.35 * (1 - (1 - found) ** 3));
    },
  };
}

/** The pit lane's one screen, which goes up as a project's panel ends and comes down again for the next, beside
    the part of the car that its shot is about. */
const SCREEN: [number, number] = [3.5, 2.1875];
const BESIDE: { wide: Hang; narrow: Hang }[] = [
  { wide: { far: 4.6, aside: 1.75, high: 1.3 }, narrow: { far: 5.2, aside: 0, high: 2.3 } },
  { wide: { far: 5.6, aside: 2.2, high: 1.35 }, narrow: { far: 4.6, aside: 0, high: 2.3 } },
  { wide: { far: 5.4, aside: 2.1, high: 1.75 }, narrow: { far: 4.6, aside: 0, high: 2.3 } },
];
function pits(): SetProps {
  const group = new Group();
  const panel = ledPanel(...SCREEN, color("pit-lane"), "screen:pit-lane", { power: 0.62, pitch: 0.0085 });
  const places = PIT.map(({ part }, k) => [spot(part, BESIDE[k].narrow), spot(part, BESIDE[k].wide)]);
  hung(panel, ...SCREEN, [0, 0, 0], 0);
  group.add(panel.group);
  const drawings: Drawing[] = [signs, template, ways].map((d) => d(HUES["pit-lane"]));
  for (const d of drawings) group.add(...d.meshes);
  /** Where the air leaves the rear wing many ways, the light behind the car would be a second answer. */
  const last = pit.length - 1;
  /** Drawn a moment before the recording gets there. */
  const head = ({ local }: Moment) => {
    const [from, to] = pitRead(projectAt(local));
    return clamp01((local - from) / (to - from) + 0.13);
  };
  return {
    group,
    head,
    hush: (m) => 0.85 * during(m.into, panelFrom("pit-lane", 2 * last + 1), m.left),
    update(m) {
      const { local, into, left, wide } = m;
      const k = projectAt(local);
      const { at, turn } = places[k][Number(wide)];
      const [name, does, end] = [0, 1, 2].map((b) => panelFrom("pit-lane", 2 * k + b));
      const down = beside(into - name, end - into + 0.5, does - name) * lowered(into, left);
      panel.group.position.set(at[0], at[1] + LIFT * (1 - down), at[2]);
      panel.group.visible = down > 0;
      panel.group.rotation.y = turn;
      drawings.forEach((d, i) => d.set({ head: head(m), power: i === k ? during(into, does, k === last ? left : end - into + 0.7) : 0, close: 0 }));
    },
  };
}

/** The finish: the car under the lights again, lit one by one as the visitor scrolls (launch.ts). */
function finish(): SetProps {
  const group = new Group();
  const light = startLights(group, 5.2, -0.6, 0.74);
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
