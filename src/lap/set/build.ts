import { BoxGeometry, Color, EdgesGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Material, type Object3D, Quaternion, Vector3 } from "three";
import { lap } from "../../content";
import { PANEL, panelFrom, type StopId } from "../chapters";
import { pit } from "../../content";
import { dissolve } from "./air";
import type { Vec3 } from "../keyframes";
import { projectAt } from "../projects";
import { rng } from "../random";
import { pitRead, READING, type ToolStop } from "../screens";
import { buildDots, type Dot, inked, startLamps } from "./dots";
import { braking, type Drawing, FOUND, signs, template, view, ways } from "./evidence";
import { ledPanel } from "./led";
import { DROOP } from "./hover";
import { beside, cameIn, during, HUES, lightsLit, lowered, PIT_HUES } from "./sets";
import { SHAPE, type Wall, wallAt, type WallOf } from "./wall";

/* What stands on each set besides the car: the recordings, as flat pictures, and else only light: particles (dots.ts)
   and what is drawn on the car (evidence.ts). Nothing is modelled here. */

/** Where a set is in its chapter: `into` screens past its start, `left` before its end (either is below 0 while
    the car is still on its way there, or gone). `lit`: the finish's lamps, 0–5 (launch.ts). `aspect`: the
    window's shape, its width over its height. `far`: how far off the camera is from the car, in metres. */
export type Moment = { local: number; into: number; left: number; time: number; started: number; lit: number; aspect: number; far: number };
/** `heat`: how hot the front brakes are there, 0–1. `quiet`: how far the particles round the car, and in the air, give way to what is read among them, 0–1.
    `head`: how much of the project's drawing is drawn, 0–1. `carry`: the car floats: it is `at` there now, turned to
    `facing`, and what is drawn on it goes with it. */
export type SetProps = { group: Group; carry?(at: Vector3, facing: Quaternion): void; head?(m: Moment): number; heat?(m: Moment): number; quiet?(m: Moment): number; update(m: Moment): void };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const color = (stop: StopId) => new Color(...HUES[stop]);

function put(o: Object3D, at: Vec3, turn: number, tilt = 0): Object3D {
  o.position.set(...at);
  o.rotation.set(tilt, turn, 0, "YXZ");
  return o;
}

/** Seconds since it was last asked; undefined where no time has gone: then things are at once as they are to be. */
function clock(): (time: number) => number | undefined {
  let last = NaN;
  return (time) => {
    const dt = time - last;
    last = time;
    return dt > 0 ? dt : undefined;
  };
}

/** The five start lights ahead of the car, in particles: embers adrift till each is lit. `n`: how many are on. */
function startLights(into: Group, step: number, light: boolean): (n: number, time: number) => void {
  const lamps = buildDots("lights", startLamps(step, 5.2, 0.6, light), { dim: 0.035, loose: 0.05 });
  into.add(lamps.points);
  const since = clock();
  return (n, time) => {
    lamps.light((i) => Number(i < n), since(time));
    lamps.set({ time });
  };
}

/** The grid: the car under the start lights. */
function grid(few: boolean): SetProps {
  const group = new Group();
  const light = startLights(group, 0.78, few);
  return { group, update: ({ local, started, time }) => light(lightsLit(local, started), time) };
}

/** What is drawn on the car, which goes with it as it floats. */
function onCar(...drawn: Object3D[]) {
  const group = new Group();
  group.add(...drawn);
  return {
    group,
    carry(at: Vector3, facing: Quaternion) {
      group.position.copy(at);
      group.quaternion.copy(facing);
    },
  };
}

/** How far up what hangs over the car waits: out of the frame. */
const LIFT = 4.8;
/** A place beyond what one of the camera's shots looks at: `far` metres past it, `aside` to the right of it and `high`
    over the ground, facing the camera. */
function spot(shot: { pos: Vec3; look: Vec3 }, { far, aside, high }: { far: number; aside: number; high: number }): { at: Vec3; turn: number } {
  const cam = new Vector3(...shot.pos);
  const out = new Vector3(...shot.look).sub(cam).setY(0).normalize();
  const at = new Vector3(...shot.look).addScaledVector(out, far).add(new Vector3(-out.z, 0, out.x).multiplyScalar(aside)).setY(high);
  return { at: [at.x, at.y, at.z], turn: Math.atan2(cam.x - at.x, cam.z - at.z) };
}
/** A recording's wall of lamps (wall.ts). It comes down once the car has stopped: `down` sets how far, 0–1. */
function hung(stop: ToolStop, hue: Color, power: number) {
  const panel = ledPanel(SHAPE, 1, hue, `screen:${stop}`, { power });
  return {
    group: panel.group,
    /** Its colour, where it comes on. */
    hue,
    hang(of: WallOf, aspect: number, down: number): Wall {
      const wall = wallAt(of, aspect);
      panel.group.position.set(wall.at[0], wall.at[1] + wall.lift * (1 - down), wall.at[2]);
      panel.group.quaternion.set(...wall.turned);
      panel.group.scale.setScalar(wall.high);
      // Out of the frame, it is out of the floor's too.
      panel.group.visible = down > 0;
      return wall;
    },
  };
}
/** How much of a sector's drawing is drawn, with its recording: from the camera's swing to the part. */
const played = (local: number, stop: keyof typeof READING) => clamp01((local - READING[stop][0] + 0.02) / (READING[stop][1] - READING[stop][0]));

/** While a recording is read, what flies before it gives way by half. */
const reads = ({ into, left }: Moment) => 0.5 * during(into, PANEL, left) * (1 - during(into, 2 * PANEL, left));

/** The race, on a wall of lamps ahead of the driver. */
function race(): SetProps {
  const group = new Group();
  const wall = hung("f1-simulator", color("f1-simulator"), 1.1);
  group.add(wall.group);
  return { group, head: ({ local }) => played(local, "f1-simulator"), quiet: reads, update: ({ into, left, aspect, far }) => void wall.hang("f1-simulator", aspect, beside(into, left, PANEL) * cameIn(far)) };
}

/** The two laps on the front wheel, as their speeds into a corner, and on the screen beyond; then the timing tower: who
    gains in each part of the lap, and where it is too close to call. */
function delta(): SetProps {
  const group = new Group();
  const hue = color("lap-delta");
  const main = hung("lap-delta", hue, 1);
  group.add(main.group);
  // The tower: a row for each part of the lap, top down. Its rows come with what the recording found (tower.ts).
  const tower = new Group();
  tower.name = "tower";
  // Whole in the picture, under the page's menu.
  tower.scale.setScalar(0.82);
  const by = spot({ pos: [-2.5, 1.35, 1.0], look: [-0.7, 1.0, 1.95] }, { far: 4.2, aside: 2.85, high: 0 });
  put(tower, by.at, by.turn);
  group.add(tower);
  const laps = braking(HUES["lap-delta"]);
  // On the tyre, which hangs down a little from the car.
  const wheel = new Group();
  wheel.position.y = -DROOP;
  wheel.add(...laps.meshes);
  const on = onCar(wheel);
  group.add(on.group);
  const head = ({ local }: Moment) => played(local, "lap-delta");
  /** The third panel: the lines from close to, and the tower. */
  const close = (m: Moment) => during(m.into, 2 * PANEL, m.left);
  return {
    group,
    carry: on.carry,
    head,
    heat: (m) => laps.heat(head(m)) * during(m.into, PANEL, m.left),
    // The rows are small letters of light: the smoke would run through them; and what passes before the recording, over it.
    quiet: (m) => Math.max(0.94 * close(m), 1.5 * reads(m)),
    update(m) {
      main.hang("lap-delta", m.aspect, beside(m.into, m.left, PANEL) * cameIn(m.far) * (1 - close(m)));
      tower.position.y = LIFT * (1 - close(m));
      tower.visible = close(m) > 0;
      laps.set({ head: head(m), power: during(m.into, PANEL, m.left), close: close(m) });
    },
  };
}

/** The security camera is made for a wall: its arm ends in a plate, this far behind its middle (in the model's metres).
    It hangs on a pole there instead, a thread of particles, with its plate against it: across the car from where its
    limits are read, and out of the way of the recording. */
const PLATE = { back: 0.3035 };
export const CCTV = (() => {
  const [at, turn, scale, pole]: [Vec3, number, number, number] = [[1.6, 1.62, -2.4], -0.6, 1.55, 0.03];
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
  };
})();

/** Under the camera: the tool on the big screen, with the junction it watched, and the car with its box, as the tool draws it. */
function traffic(few: boolean): SetProps {
  const group = new Group();
  const hue = color("vehicle-counter");
  const wall = hung("vehicle-counter", hue, 0.85);
  group.add(wall.group);
  // What the camera on the car takes in: out to the screen, wherever it hangs.
  let cone: Drawing | undefined;
  let seen: Vec3[] | undefined;
  // The pole the camera hangs on; its model goes there when it comes.
  const post = new Group();
  post.name = "camera-mount";
  const { at, turn, foot } = CCTV;
  put(post, at, turn);
  const next = rng(31);
  const thread = Array.from({ length: few ? 260 : 620 }, (): Dot => {
    const [a, r] = [next() * Math.PI * 2, CCTV.pole * Math.sqrt(next())];
    return { at: [foot[0] + r * Math.cos(a), at[1] - 0.05 + next() * (4.65 - at[1]), foot[2] + r * Math.sin(a)], tint: HUES["vehicle-counter"].map((c) => 0.8 * c + 0.12) as unknown as Vec3, size: 0.009 };
  });
  const pole = buildDots("pole", thread);
  group.add(post, pole.points);
  // The box round the car: twelve bars.
  const mark = new Group();
  mark.name = "mark";
  const bar = new MeshBasicMaterial({ name: "set:mark", color: new Color(...HUES["vehicle-counter"]).multiplyScalar(3) });
  const edges = new EdgesGeometry(new BoxGeometry(...FOUND.size)).getAttribute("position");
  const bars = new InstancedMesh(new BoxGeometry(1, 1, 1), bar, edges.count / 2);
  const m = new Matrix4();
  for (let i = 0; i < edges.count; i += 2) {
    const a = new Vector3().fromBufferAttribute(edges, i);
    const b = new Vector3().fromBufferAttribute(edges, i + 1);
    const d = b.clone().sub(a);
    const s = new Vector3(Math.abs(d.x) + 0.01, Math.abs(d.y) + 0.01, Math.abs(d.z) + 0.01);
    bars.setMatrixAt(i / 2, m.compose(a.add(b).multiplyScalar(0.5), new Quaternion(), s));
  }
  bars.position.set(...FOUND.at);
  bars.frustumCulled = false;
  mark.add(bars);
  const on = onCar(mark);
  group.add(on.group);
  return {
    group,
    carry(at, facing) {
      on.carry(at, facing);
      cone?.carry!(at, facing);
    },
    head: ({ local }) => played(local, "vehicle-counter"),
    quiet: reads,
    update({ into, left, aspect, far }) {
      // Seen whole, the car has the picture to itself.
      const shows = cameIn(far);
      pole.set({ color: [shows, shows, shows] });
      post.visible = shows > 0;
      post.traverse((o) => {
        if (o instanceof Mesh) (o.material as Material).opacity = shows;
      });
      const { corners } = wall.hang("vehicle-counter", aspect, beside(into, left, PANEL) * shows);
      if (corners !== seen) {
        // A window of another shape has another wall.
        if (cone) {
          group.remove(...cone.meshes);
          for (const mesh of cone.meshes) (mesh.geometry.dispose(), (mesh.material as Material).dispose());
        }
        cone = view(corners, HUES["vehicle-counter"]);
        group.add(...cone.meshes);
        seen = corners;
      }
      cone!.set({ head: clamp01((into - PANEL + 0.05) / 0.4) * (1 - 0.95 * during(into, 2 * PANEL, left)), power: during(into, PANEL, left), close: 0 });
      // It takes the tool a moment to find it: the box closes on the car, and goes as the
      // camera swings in close.
      const found = clamp01((into - 0.5) / 0.34) * clamp01((PANEL + 0.05 - into) / 0.1);
      mark.visible = found > 0;
      mark.scale.setScalar(1.35 - 0.35 * (1 - (1 - found) ** 3));
    },
  };
}

/** The pit lane's one screen goes up as a project's panel ends and comes down again for the next. */
function pits(): SetProps {
  const group = new Group();
  const panel = hung("pit-lane", color("pit-lane"), 0.62);
  group.add(panel.group);
  const drawings: Drawing[] = [signs, template, ways].map((d, k) => d(PIT_HUES[k]));
  const on = onCar(...drawings.flatMap((d) => d.meshes));
  group.add(on.group);
  /** Where the air leaves the rear wing many ways, the light behind the car would be a second answer. */
  const last = pit.length - 1;
  /** Drawn a moment before the recording gets there. */
  const head = ({ local }: Moment) => {
    const [from, to] = pitRead(projectAt(local));
    return clamp01((local - from) / (to - from) + 0.13);
  };
  return {
    group,
    carry: on.carry,
    head,
    quiet({ local, into }) {
      const k = projectAt(local);
      const [does, end] = [1, 2].map((b) => panelFrom("pit-lane", 2 * k + b));
      return 0.45 * during(into, does, end - into + 0.7);
    },
    update(m) {
      const { local, into, left, aspect, far } = m;
      const k = projectAt(local);
      panel.hue.setRGB(...PIT_HUES[k]);
      const [name, does, end] = [0, 1, 2].map((b) => panelFrom("pit-lane", 2 * k + b));
      panel.hang(k as WallOf, aspect, beside(into - name, end - into + 0.5, does - name) * lowered(into, left) * cameIn(far));
      drawings.forEach((d, i) => d.set({ head: head(m), power: i === k ? during(into, does, k === last ? left : end - into + 0.7) : 0, close: 0 }));
    },
  };
}

/** The finish: the car under the lights again, lit one by one as the visitor scrolls (launch.ts). */
function finish(few: boolean): SetProps {
  const group = new Group();
  const light = startLights(group, 0.74, few);
  return { group, update: ({ lit, time }) => light(lit, time) };
}

function build(stop: StopId, few: boolean): SetProps {
  if (stop === "grid") return grid(few);
  if (stop === "f1-simulator") return race();
  if (stop === "lap-delta") return delta();
  if (stop === "vehicle-counter") return traffic(few);
  if (stop === "pit-lane") return pits();
  if (stop === "contact") return finish(few);
  return { group: new Group(), update() {} };
}

/** `few`: as many particles as a phone draws. */
export function buildSet(stop: StopId, few = false): SetProps {
  const set = build(stop, few);
  set.group.traverse((o) => {
    if (o instanceof Mesh && (o.material instanceof MeshStandardMaterial || o.material instanceof MeshBasicMaterial)) dissolve(o.material);
  });
  return set;
}

/** The gate over each chapter line, in particles: the car passes under it at full speed, and the colour turns. Its
    letters say where the road goes. */
export type Gate = { group: Group; set(o: { z: number | undefined; solid: number; to: StopId; turn: number; from: Vec3; hue: Vec3; time?: number }): void; paint(): void };
/** The letters' picture: a dot to a pixel. */
const LETTERS: [number, number] = [216, 28];
export function buildGate(few = false): Gate {
  const group = new Group();
  group.name = "gate";
  const [W, H] = [8.2, 3.9];
  const next = rng(29);
  const frame = Array.from({ length: few ? 1100 : 3200 }, (_, i): Dot => {
    // Along its posts and its beam: most close to one line, and some about it.
    const l = next() * (W + 2 * H);
    const stray = i % 4 === 0;
    const off = (stray ? 0.34 : 0.045) * Math.sqrt(next());
    const a = next() * Math.PI * 2;
    const [u, v] = [off * Math.cos(a), off * Math.sin(a)];
    const at: Vec3 = l < H ? [-W / 2 + u, l, v] : l < H + W ? [l - H - W / 2, H + u, v] : [W / 2 + u, l - H - W, v];
    const k = stray ? 0.35 : 1;
    return { at: [at[0], Math.max(0.02, at[1]), at[2]], tint: [k, k, k], size: stray ? 0.014 : 0.022 };
  });
  const arch = buildDots("gate", frame, { near: [0.8, 2.4] });
  const sign = buildDots("gate-letters", [], { near: [0.8, 2.4], reads: true });
  // Under the beam, as a board hangs: over it, it would be behind the page's own menu.
  sign.points.position.y = H - 0.62;
  group.add(arch.points, sign.points);
  group.visible = false;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = LETTERS;
  let shown: StopId | undefined;
  const paint = () => {
    if (!shown) return;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.clearRect(0, 0, ...LETTERS);
    c.fillStyle = "#f4f1ea";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `800 26px "Archivo Variable", sans-serif`;
    c.fillText(lap.stops.find((s) => s.id === shown)?.label ?? "", LETTERS[0] / 2, LETTERS[1] / 2 + 1);
    sign.put(inked(c.getImageData(0, 0, ...LETTERS), 0.026, 0, 1.7));
  };
  return {
    group,
    paint,
    set({ z, solid, to, turn, from, hue, time }) {
      group.visible = z !== undefined && solid > 0;
      if (z === undefined || solid <= 0) return;
      group.position.z = z;
      arch.set({ solid, time, color: [0, 1, 2].map((i) => 2.6 * (from[i] + (hue[i] - from[i]) * turn)) as unknown as Vec3 });
      sign.set({ solid, time });
      if (to !== shown) {
        shown = to;
        paint();
      }
    },
  };
}
