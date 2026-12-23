import { BoxGeometry, type CanvasTexture, Color, CylinderGeometry, EdgesGeometry, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion, TorusGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { StopId } from "../chapters";
import type { Vec3 } from "../keyframes";
import { PIT } from "../path";
import { isLight, type Tier } from "../tier";
import { BOARD, boardProjects, paintBoard } from "./boards";
import { ledPanel, panelTexture } from "./led";
import { buildTrails, type Trails } from "./trails";
import { boardUp, HUES, lightsLit } from "./sets";

/* What stands on each set besides the car. Everything is close, and lit; nothing is there to fill space. */

/** `lit`: the finish's lamps, 0–5 (launch.ts). */
export type SetProps = { group: Group; trails?: Trails; update(local: number, time: number, started: number, lit: number): void };

const METAL = new MeshStandardMaterial({ name: "set:metal", color: 0x17171a, roughness: 0.42, metalness: 0.7 });
/** Painted matt: what stands by a strong lamp, and would only catch it as a smear. */
const MATT = new MeshStandardMaterial({ name: "set:matt", color: 0x0b0b0d, roughness: 0.95, metalness: 0 });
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
  return { group, trails, update: (local, _time, started) => light(lightsLit(local, started)) };
}

/** A wall of lamps beside the track playing the tool's recording, and the marshals' panels, waving yellow. */
function scam(): SetProps {
  const group = new Group();
  const hue = color("scam-detection");
  const wall = ledPanel(4.3, 2.69, hue, "screen:scam-detection", { power: 1.35, pitch: 0.011 });
  put(wall.group, [1.75, 1.62, -2.75], -0.28);
  group.add(wall.group);
  for (const x of [-0.2, 3.7]) group.add(pole([x, 0, -2.9 + (x - 1.7) * 0.28], [x, 0.4, -2.9 + (x - 1.7) * 0.28], 0.06));
  const flags = [
    { at: [-1.2, 2.62, -3.3] as Vec3, size: 0.8 },
    { at: [-2.35, 2.62, -3.05] as Vec3, size: 0.8 },
  ].map(({ at, size }) => {
    const p = ledPanel(size, size, hue, "flag", { power: 1.6, pitch: 0.05 });
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const x = c.getContext("2d")!;
    x.fillStyle = "#e0b040";
    x.fillRect(0, 0, 32, 32);
    p.face.material.uniforms.map.value = panelTexture(c, "flag");
    put(p.group, at, 0.35);
    group.add(p.group, pole([at[0], 0, at[2] - 0.08], [at[0], at[1], at[2] - 0.08], 0.035));
    return p.face.material;
  });
  const trails = buildTrails([[-7, 0.2, -4.6], [-2.6, 0.14, -1.7], [-1.35, 0.1, 0.8], [-1.6, 0.12, 2.6], [-3.4, 0.4, 5.5]]);
  group.add(trails.group);
  return {
    group,
    trails,
    update(_local, time) {
      // Double-waved yellows: the two take turns.
      flags.forEach((m, i) => (m.uniforms.uOn.value = Math.sin(time * 5 + i * Math.PI) > 0 ? 1 : 0.06));
    },
  };
}

/** The pit wall: the recording on its main screen, the timing tower of skills beside it. */
function resume(): SetProps {
  const group = new Group();
  const hue = color("resume-analyzer");
  const main = ledPanel(3.3, 2.06, hue, "screen:resume-analyzer", { power: 1.25, pitch: 0.008 });
  put(main.group, [-0.75, 1.62, -2.6], 0.24);
  group.add(main.group);
  // The tower: a row a skill, top down.
  const tower = new Group();
  tower.name = "tower";
  const row = new PlaneGeometry(0.92, 0.225);
  const uv = row.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  tower.add(box([1.02, 2.62, 0.12], [0, 1.52, -0.07]));
  for (let i = 0; i < 10; i++) {
    const r = new Mesh(row, new MeshBasicMaterial({ color: 0x020408 }));
    r.name = `tower-row-${i}`;
    r.position.set(0, 2.68 - i * 0.256, 0);
    tower.add(r);
  }
  put(tower, [-3.2, 0.05, -2.1], 0.5);
  group.add(tower);
  // The desk under them, and the roof they hang from.
  group.add(box([4.9, 0.07, 0.55], [-1.5, 0.47, -2.35]), box([5.1, 0.06, 1], [-1.5, 2.92, -2.4]));
  for (const x of [-3.95, 0.95]) group.add(pole([x, 0, -2.6], [x, 2.92, -2.6], 0.03));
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
    update(local) {
      const on = Math.min(1, Math.max(0, (local - 0.12) / 0.12)) * Math.min(1, Math.max(0, (1 - local) / 0.08));
      ring.visible = on > 0;
      (ring.material as MeshBasicMaterial).opacity = on;
    },
  };
}

/** Under the camera: the junction it watched on the big screen, and the car with its box, as the tool draws it. */
function traffic(): SetProps {
  const group = new Group();
  const hue = color("vehicle-counter");
  const wall = ledPanel(4.6, 2.59, hue, "screen:vehicle-counter", { power: 0.85, pitch: 0.011 });
  put(wall.group, [1.35, 1.72, -3], -0.16);
  group.add(wall.group);
  for (const x of [-0.6, 3.3]) group.add(pole([x, 0, -3.1], [x, 0.5, -3.1], 0.06));
  // The camera's bracket; its model hangs here when it comes.
  const post = new Group();
  post.name = "camera-mount";
  put(post, [-1.86, 2.66, 2.86], 0);
  group.add(post, pole([-1.86, 2.8, 2.86], [-1.86, 4.2, 2.86], 0.022));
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
    update(local) {
      mark.position.z = -0.12;
      // It takes the tool a moment to find it: the box closes on the car.
      const found = Math.min(1, Math.max(0, (local - 0.12) / 0.09));
      mark.visible = found > 0;
      mark.scale.setScalar(1.35 - 0.35 * (1 - (1 - found) ** 3));
    },
  };
}

/** How high the pit lane's boards stand: over what the car lifts out. */
const STAND = 2.05;
/** The F1 simulator on the big screen beside the car, then a board per project, each beyond the part of the
    car its shot looks past. */
function pits(tier: Tier): SetProps {
  const group = new Group();
  const hue = color("pit-lane");
  const big = ledPanel(4.9, 2.76, hue, "screen:pit-lane", { power: 1.35, pitch: 0.011 });
  put(big.group, [1.9, 1.95, -3.3], -0.42);
  group.add(big.group);
  const family = `"Archivo Variable", sans-serif`;
  const [bw, bh] = isLight(tier) ? [BOARD[0] / 2, BOARD[1] / 2] : BOARD;
  const boards = boardProjects().map((p, k) => {
    const shot = PIT[k + 1];
    const panel = ledPanel(2.5, 1.5625, hue, `board-${k + 1}`, { power: 1.25, pitch: 0.0085 });
    const cam = new Vector3(...shot.pos);
    const out = new Vector3(...shot.look).sub(cam).setY(0).normalize();
    const at = new Vector3(...shot.look).addScaledVector(out, 2.9).setY(STAND);
    put(panel.group, [at.x, at.y, at.z], Math.atan2(-out.x, -out.z) + 0.16 * shot.shift);
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [bw, bh];
    const texture = panelTexture(canvas, `board:${p.title}`);
    panel.face.material.uniforms.map.value = texture;
    const post = pole([0, -STAND, -0.1], [0, 0, -0.1], 0.04);
    panel.group.add(post);
    group.add(panel.group);
    return { p, k, panel, canvas, texture };
  });
  const paint = () => {
    for (const b of boards) {
      const c = b.canvas.getContext("2d")!;
      c.setTransform(1, 0, 0, 1, 0, 0);
      paintBoard(b.canvas, b.p, "#b99ce4", family);
      b.texture.needsUpdate = true;
    }
  };
  paint();
  // Again in the site's own typeface, once it is in.
  void document.fonts?.load(`800 40px ${family}`).then(paint);
  const trails = buildTrails([[-8, 0.2, 3], [-2.6, 0.12, 2.6], [-1.3, 0.1, 0.2], [-1.4, 0.1, -2.4], [0.6, 0.12, -3.7], [6, 0.3, -5.2]]);
  group.add(trails.group);
  const n = boards.length + 1;
  const stand = (board: Group, up: number) => {
    board.visible = up > 0;
    board.position.y = STAND - 3.6 * (1 - up);
  };
  return {
    group,
    trails,
    update(local) {
      const here = local * n;
      stand(big.group, boardUp(0, here, n));
      for (const b of boards) {
        stand(b.panel.group, boardUp(b.k + 1, here, n));
        // Its picture comes as it rises.
        b.panel.face.material.uniforms.uWipe.value = Math.min(1, Math.max(0, (here - (b.k + 1) + 0.06) / 0.3));
      }
    },
  };
}

/** The finish: the car under the lights again, lit one by one as the visitor scrolls (launch.ts). */
function finish(): SetProps {
  const group = new Group();
  // All five in a phone's narrow frame, seen from the car's side.
  const light = startLights(group, 0.42, 0.7);
  return { group, update: (_local, _time, _started, lit) => light(lit) };
}

function build(stop: StopId, tier: Tier): SetProps {
  if (stop === "grid") return grid();
  if (stop === "scam-detection") return scam();
  if (stop === "resume-analyzer") return resume();
  if (stop === "vehicle-counter") return traffic();
  if (stop === "pit-lane") return pits(tier);
  if (stop === "contact") return finish();
  return { group: new Group(), update() {} };
}

export function buildSet(stop: StopId, tier: Tier): SetProps {
  const set = build(stop, tier);
  fuse(set.group);
  return set;
}
