import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  SRGBColorSpace,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { circuit, CORNERS, PIT_LANE, TRACK_WIDTH } from "../circuit";
import type { Vec3 } from "../keyframes";
import { LANDMARKS } from "../landmarks";
import { PATH } from "../path";
import { flickering } from "./air";
import { HEAD_HEIGHT } from "./reflections";
import { rng } from "./random";
import { FOG, pitCentre, PIT_RAMP, yaw } from "./surface";

/* The trackside: barriers, floodlight towers and the pools of light under them, hoardings, grandstands,
   the pit wall, trees and the dust in the floodlights. Where everything goes is worked out first, as plain
   data (layout), so it can be tested against the track, the pit lane, the landmarks and the camera; then
   each kind is drawn as one instanced mesh (buildDressing). */

export type Kind = "barriers" | "towers" | "pools" | "hoardings" | "stands" | "pitWall" | "trees";
/** Where one thing stands: its base on the ground, its turn about the vertical, and its scale. Barriers
    and the pit wall stretch along their length (local z) by `scale`; trees scale all over; the rest are
    full size. */
export type Spot = { pos: Vec3; yaw: number; scale: number };
export type Layout = Record<Kind, Spot[]> & { dust: Vec3[] };

/** Each kind's half-size at scale 1, in its own frame: x across it, y up (from its base), z along it. A
    hoarding, a stand or a floodlight faces the track along its local +z. */
export const EXTENTS: Record<Kind, Vec3> = {
  barriers: [0.3, 0.45, 1.5],
  towers: [1.2, 8.6, 0.5],
  pools: [9, 0.01, 9],
  hoardings: [3, 1.65, 0.15],
  stands: [15, 3, 6],
  pitWall: [0.2, 0.6, 2.5],
  trees: [3, 5, 3],
};

const scaleOf = (kind: Kind, s: Spot): Vec3 =>
  kind === "barriers" || kind === "pitWall" ? [1, 1, s.scale] : kind === "trees" ? [s.scale, s.scale, s.scale] : [1, 1, 1];

/** How far a point is from a thing's box (0 inside it). */
export function obbDistance(kind: Kind, s: Spot, p: Vec3): number {
  const [hx, hy, hz] = EXTENTS[kind];
  const [sx, sy, sz] = scaleOf(kind, s);
  const dx = p[0] - s.pos[0];
  const dz = p[2] - s.pos[2];
  const c = Math.cos(s.yaw);
  const n = Math.sin(s.yaw);
  const lx = dx * c - dz * n;
  const lz = dx * n + dz * c;
  const ly = p[1] - s.pos[1] - hy * sy;
  const ox = Math.max(0, Math.abs(lx) - hx * sx);
  const oy = Math.max(0, Math.abs(ly) - hy * sy);
  const oz = Math.max(0, Math.abs(lz) - hz * sz);
  return Math.hypot(ox, oy, oz);
}

/** A thing's reach from its base point, across the ground. */
const reach = (kind: Kind, s: Spot) => {
  const [hx, , hz] = EXTENTS[kind];
  const [sx, , sz] = scaleOf(kind, s);
  return Math.hypot(hx * sx, hz * sz);
};

/** Points in a flat grid of cells, to find the ones near a place quickly. */
class PointGrid {
  private cells = new Map<string, Vec3[]>();
  constructor(points: Vec3[], private size: number) {
    for (const p of points) {
      const k = this.key(Math.floor(p[0] / size), Math.floor(p[2] / size));
      const cell = this.cells.get(k);
      if (cell) cell.push(p);
      else this.cells.set(k, [p]);
    }
  }
  private key = (i: number, j: number) => `${i},${j}`;
  /** Every point within r of (x, z) across the ground, and some a little further. */
  *near(x: number, z: number, r: number): Generator<Vec3> {
    const n = Math.ceil(r / this.size);
    const i0 = Math.floor(x / this.size);
    const j0 = Math.floor(z / this.size);
    for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) yield* this.cells.get(this.key(i, j)) ?? [];
  }
}

/** True if every point of the grid is more than `clear` metres from the thing's box. */
function clearOf(grid: PointGrid, kind: Kind, s: Spot, clear: number, groundOnly = false): boolean {
  for (const p of grid.near(s.pos[0], s.pos[2], reach(kind, s) + clear)) {
    const q: Vec3 = groundOnly ? [p[0], s.pos[1] + EXTENTS[kind][1] * scaleOf(kind, s)[1], p[2]] : p;
    if (obbDistance(kind, s, q) <= clear) return false;
  }
  return true;
}

const M = (metres: number) => metres / circuit.length;
const HALF = TRACK_WIDTH / 2;

/* What everything keeps clear of: the track's centreline and the pit lane's centre (points every metre),
   the camera's path, and its line of sight to what it frames. Built once, on first use. */
let guards: { track: PointGrid; pit: PointGrid; camera: PointGrid; sight: PointGrid } | undefined;
function guard() {
  if (guards) return guards;
  const n = Math.ceil(circuit.length);
  const track = Array.from({ length: n }, (_, i) => circuit.at(i / n, 0, 0));
  const from = PIT_LANE.from - PIT_RAMP;
  const to = PIT_LANE.to + PIT_RAMP;
  const pn = Math.ceil((to - from) * circuit.length);
  const pit = Array.from({ length: pn + 1 }, (_, i) => {
    const u = from + ((to - from) * i) / pn;
    return circuit.at(u, pitCentre(u), 0);
  });
  const camera = Array.from({ length: 4001 }, (_, i) => PATH(i / 4000).pos);
  const sight: Vec3[] = [];
  for (let i = 0; i <= 400; i++) {
    const { pos, look } = PATH(i / 400);
    const d = Math.hypot(look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]);
    const steps = Math.ceil(d / 2);
    for (let k = 1; k < steps; k++) {
      const f = k / steps;
      sight.push([pos[0] + (look[0] - pos[0]) * f, pos[1] + (look[1] - pos[1]) * f, pos[2] + (look[2] - pos[2]) * f]);
    }
  }
  guards = { track: new PointGrid(track, 20), pit: new PointGrid(pit, 20), camera: new PointGrid(camera, 10), sight: new PointGrid(sight, 10) };
  return guards;
}

/** Each landmark's footprint on the ground: centre, heading and half-size. */
const FOOTPRINTS = LANDMARKS.map((l) => {
  const [x, , z] = circuit.at(l.u, l.side, 0);
  return { x, z, yaw: yaw(l.u), hx: l.size[0] / 2, hz: l.size[2] / 2 };
});
/** True if the thing keeps `clear` metres from every landmark's footprint. */
function clearOfLandmarks(kind: Kind, s: Spot, clear: number) {
  const r = reach(kind, s);
  for (const f of FOOTPRINTS) {
    const dx = s.pos[0] - f.x;
    const dz = s.pos[2] - f.z;
    const c = Math.cos(f.yaw);
    const n = Math.sin(f.yaw);
    const lx = Math.max(0, Math.abs(dx * c - dz * n) - f.hx);
    const lz = Math.max(0, Math.abs(dx * n + dz * c) - f.hz);
    if (Math.hypot(lx, lz) - r < clear) return false;
  }
  return true;
}

/** Turned to face a point across the ground. */
const facing = (from: Vec3, to: Vec3) => Math.atan2(to[0] - from[0], to[2] - from[2]);
/** How much longer the line `side` metres right of the centreline is than the centreline, at u. */
const stretch = (u: number, side: number) => Math.max(0.2, 1 - side * circuit.curvature(u));

/** Where every piece of the trackside goes, for a scenery density (1 on the medium tier). The same on
    every visit for the same density. */
export function layout(density: number, seed = 1): Layout {
  const g = guard();
  /** Clear of the track's edges and of the pit lane, by the given margins. */
  const offRoad = (kind: Kind, s: Spot, track: number, pit: number) =>
    clearOf(g.track, kind, s, HALF + track, true) && clearOf(g.pit, kind, s, 4 + pit, true);
  const inTheWay = (kind: Kind, s: Spot) => !clearOf(g.camera, kind, s, 2) || !clearOf(g.sight, kind, s, 2);

  // Barriers: 3 m sections 14 m either side of the centreline, all the way round.
  const barriers: Spot[] = [];
  for (let m = 1.5; m < circuit.length; m += 3) {
    const u = M(m);
    for (const side of [-(HALF + 8), HALF + 8]) {
      const s: Spot = { pos: circuit.at(u, side, 0), yaw: yaw(u), scale: stretch(u, side) };
      if (offRoad("barriers", s, 6, 6) && clearOfLandmarks("barriers", s, 2) && clearOf(g.camera, "barriers", s, 2)) barriers.push(s);
    }
  }

  // Floodlights: a 16 m tower every 70 m, alternating sides, lighting the track beside it.
  const towers: Spot[] = [];
  const pools: Spot[] = [];
  for (let n = 0, m = 35; m < circuit.length; n++, m += 70) {
    const u = M(m);
    const side = n % 2 === 0 ? HALF + 14 : -(HALF + 14);
    const pos = circuit.at(u, side, 0);
    const s: Spot = { pos, yaw: facing(pos, circuit.at(u, 0, 0)), scale: 1 };
    if (!offRoad("towers", s, 6, 6) || !clearOfLandmarks("towers", s, 10) || inTheWay("towers", s)) continue;
    towers.push(s);
    pools.push({ pos: circuit.at(u, Math.sign(side) * 4, 0.035), yaw: yaw(u), scale: 1 });
  }

  // Hoardings: three on the outside of every corner, and four photo boards along the main straight, on
  // the left, facing the grid.
  const hoardings: Spot[] = [];
  /** A board `side` metres off the centreline, facing the track `back` metres before it. */
  const board = (u: number, side: number, back = 0) => {
    const pos = circuit.at(u, side, 0);
    hoardings.push({ pos, yaw: facing(pos, circuit.at(u - M(back), 0, 0)), scale: 1 });
  };
  for (const c of CORNERS) {
    const side = -Math.sign(circuit.curvature(c.u)) * (HALF + 9.5);
    for (const d of [-25, 0, 25]) board(c.u + M(d), side);
  }
  for (const d of [45, 85, 125, 165]) board(M(d), -(HALF + 9.5), 18);

  // Grandstands: three along the main straight on the right, two outside turn 1.
  const stands: Spot[] = [];
  const stand = (u: number, side: number) => {
    const pos = circuit.at(u, side, 0);
    stands.push({ pos, yaw: facing(pos, circuit.at(u, 0, 0)), scale: 1 });
  };
  for (const d of [70, 110, 150]) stand(M(d), HALF + 8 + 9);
  const t1 = CORNERS[0];
  const t1Out = -Math.sign(circuit.curvature(t1.u));
  for (const d of [-15, 25]) stand(t1.u + M(d), t1Out * (HALF + 8 + 10));

  // The pit wall: on the pit lane's track side, the length of the pits.
  const pitWall: Spot[] = [];
  for (let m = PIT_LANE.from * circuit.length + 2.5; m < PIT_LANE.to * circuit.length; m += 5) {
    const u = M(m);
    const side = PIT_LANE.side + 4.5;
    pitWall.push({ pos: circuit.at(u, side, 0), yaw: yaw(u), scale: stretch(u, side) });
  }

  // Trees: scattered 25 to 220 m out (the fog hides anything further from the camera), never near the
  // track, the pits or a landmark, nor in the camera's way.
  const random = rng(seed);
  const trees: Spot[] = [];
  const want = Math.round(700 * density);
  for (let tries = 0; trees.length < want && tries < want * 30; tries++) {
    const u = random();
    const side = (random() < 0.5 ? -1 : 1) * (25 + 195 * random());
    const s: Spot = { pos: circuit.at(u, side, 0), yaw: random() * Math.PI * 2, scale: 0.6 + 0.8 * random() };
    if (offRoad("trees", s, 19, 21) && clearOfLandmarks("trees", s, 20) && !inTheWay("trees", s)) trees.push(s);
  }

  // Dust hanging in the floodlights.
  const dust: Vec3[] = [];
  const motes = Math.round(2500 * density);
  for (let i = 0; i < motes && pools.length; i++) {
    const p = pools[Math.floor(random() * pools.length)].pos;
    const a = random() * Math.PI * 2;
    const r = 8 * Math.sqrt(random());
    dust.push([p[0] + Math.cos(a) * r, DUST_BAND[0] + (DUST_BAND[1] - DUST_BAND[0]) * random(), p[2] + Math.sin(a) * r]);
  }

  return { barriers, towers, pools, hoardings, stands, pitWall, trees, dust };
}

/* ── Drawing ───────────────────────────────────────────────────────────────────────────────────────── */

const linearByte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);

/** A hoarding with no words: graphite, a white band and grey blocks. */
function hoardingTexture(): DataTexture {
  const W = 128;
  const H = 64;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 0.12;
      if (y > 8 && y < 13) v = 0.85;
      else if (y > 22 && y < 52 && ((x > 10 && x < 46) || (x > 56 && x < 74))) v = 0.32;
      else if (y > 22 && y < 52 && x > 84 && x < 118) v = 0.2;
      const b = linearByte(v);
      data.set([b, b, Math.min(255, b + 3), 255], (y * W + x) * 4);
    }
  const tex = new DataTexture(data, W, H);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** A soft round pool of light, brightest in the middle. */
function poolTexture(): DataTexture {
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const r = Math.hypot(x - N / 2 + 0.5, y - N / 2 + 0.5) / (N / 2);
      const v = linearByte((1 - Math.min(1, r)) ** 2);
      data.set([v, v, v, 255], (y * N + x) * 4);
    }
  const tex = new DataTexture(data, N, N);
  tex.needsUpdate = true;
  return tex;
}

/** Paints a whole geometry one colour, as a vertex colour. */
function tint(g: BufferGeometry, c: Color): BufferGeometry {
  const n = g.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

/** The side of a neighbourhood, in metres: what runs the length of the lap is drawn one neighbourhood per
    call, so the ones out of view or past the fog cost nothing. */
const CELL = 160;

/** One instanced mesh per neighbourhood the spots fall in, each with a bounding sphere of its own. */
function chunked(name: string, geometry: BufferGeometry, material: Material, kind: Kind, spots: Spot[]): InstancedMesh[] {
  const cells = new Map<string, Spot[]>();
  for (const s of spots) {
    const k = `${Math.floor(s.pos[0] / CELL)},${Math.floor(s.pos[2] / CELL)}`;
    const cell = cells.get(k);
    if (cell) cell.push(s);
    else cells.set(k, [s]);
  }
  return [...cells.values()].map((cell) => instanced(name, geometry, material, kind, cell));
}

function instanced(name: string, geometry: BufferGeometry, material: Material, kind: Kind, spots: Spot[], lift = 0) {
  const mesh = new InstancedMesh(geometry, material, spots.length);
  mesh.name = name;
  const o = new Object3D();
  spots.forEach((s, i) => {
    o.position.set(s.pos[0], s.pos[1] + lift, s.pos[2]);
    o.rotation.set(0, s.yaw, 0);
    o.scale.set(...scaleOf(kind, s));
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  });
  mesh.computeBoundingSphere();
  return mesh;
}

export type Dressing = {
  group: Group;
  /** The twelve hoardings that take a photo each. */
  photoBoards: Mesh[];
  /** The floodlights' heads and the pools of light under them: their colour follows the chapter's lamps,
      and the failing ones flicker together (by instance: tower i lights pool i). */
  lamps: { heads: MeshStandardMaterial; pools: MeshBasicMaterial };
  /** The dust in the floodlights: it drifts, and falls as drizzle where the mood says so. */
  dust: PointsMaterial;
  /** Where each floodlight's head is, in the world. */
  heads: Vec3[];
  /** Show the neighbourhoods within the fog's reach of the camera, and hide the rest. */
  update(camera: Vec3): void;
};

/** How far a floodlight's head leans out from its pole, towards the track (local +z), in metres. */
const LAMP_REACH = 0.3;

/** The dust's band above the ground, in metres: the layout puts motes in it, and they fall through it. */
const DUST_BAND = [0.5, 9.5] as const;

/** Makes the dust drift: each mote wanders about its place and falls `uFallen` metres (at its own pace),
    wrapping back to the top of its band. Its uniforms are on `userData.uniforms`; the mood sets them. */
function drifting(material: PointsMaterial): void {
  const uniforms = { uTime: { value: 0 }, uFallen: { value: 0 } };
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uFallen;\nattribute float aSeed;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
  float s = aSeed;
  transformed.x += 0.35 * sin(uTime * (0.3 + 0.4 * s) + s * 20.0);
  transformed.z += 0.35 * cos(uTime * (0.25 + 0.35 * s) + s * 13.0);
  float h = transformed.y - ${DUST_BAND[0].toFixed(1)} - uFallen * (0.7 + 0.6 * s) + 0.25 * sin(uTime * 0.5 + s * 9.0);
  transformed.y = ${DUST_BAND[0].toFixed(1)} + mod(h, ${(DUST_BAND[1] - DUST_BAND[0]).toFixed(1)});`,
      );
  };
  material.customProgramCacheKey = () => "dust";
}

/** One instanced mesh per kind (the floodlights are two: towers and their lamps), except what runs the
    length of the lap (barriers, the pit wall and the trees), which is one per neighbourhood; dust as
    points; and the twelve photo boards as meshes of their own, ready for a picture each. */
export function buildDressing(l: Layout): Dressing {
  const group = new Group();
  group.name = "dressing";
  const concrete = new MeshStandardMaterial({ color: new Color("#8d8f91"), roughness: 0.95, metalness: 0 });
  const chunks: InstancedMesh[] = [];
  const addChunks = (meshes: InstancedMesh[]) => {
    chunks.push(...meshes);
    for (const m of meshes) group.add(m);
    return meshes;
  };

  addChunks(chunked("barriers", new BoxGeometry(0.6, 0.9, 3).translate(0, 0.45, 0), concrete, "barriers", l.barriers));
  addChunks(chunked("pit-wall", new BoxGeometry(0.4, 1.2, 5).translate(0, 0.6, 0), concrete, "pitWall", l.pitWall));

  const pole = new CylinderGeometry(0.18, 0.28, 16, 6).translate(0, 8, 0);
  group.add(instanced("light-poles", pole, new MeshStandardMaterial({ color: new Color("#55585d"), roughness: 0.6, metalness: 0.5 }), "towers", l.towers));
  const lamp = new BoxGeometry(2.4, 1.2, 0.4).rotateX(0.45).translate(0, HEAD_HEIGHT, LAMP_REACH);
  const lampLight = new MeshStandardMaterial({ color: new Color(0, 0, 0), emissive: new Color("#ffe2b0"), emissiveIntensity: 1.6 });
  group.add(instanced("light-heads", lamp, lampLight, "towers", l.towers));
  const poolLight = new MeshBasicMaterial({
      color: new Color("#ffe2b0"),
      map: poolTexture(),
      transparent: true,
      opacity: 0.3,
      blending: AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  const pools = instanced("light-pools", new PlaneGeometry(18, 18).rotateX(-Math.PI / 2), poolLight, "pools", l.pools);
  flickering(lampLight, "emissive");
  flickering(poolLight, "color");
  group.add(pools);

  const plain = hoardingTexture();
  const boardMaterial = new MeshStandardMaterial({ map: plain, emissiveMap: plain, emissive: new Color(1, 1, 1), emissiveIntensity: 0.25, roughness: 0.8 });
  group.add(instanced("hoardings", new BoxGeometry(6, 3, 0.12).translate(0, 1.8, 0), boardMaterial, "hoardings", l.hoardings));

  // The photo boards: the middle hoarding of every corner, and the four along the main straight. Their
  // pictures are mapped as glTF maps them (v = 0 at the top), so a KTX2 photo, which can't be flipped as
  // it uploads, lands upright; the plain board's texture is flipped back to match its neighbours.
  const photoSpots = [...CORNERS.map((_, i) => l.hoardings[i * 3 + 1]), ...l.hoardings.slice(CORNERS.length * 3)];
  const face = new PlaneGeometry(6, 3);
  /** How far a board reaches from its centre: half its diagonal. */
  const BOARD_REACH = Math.hypot(3, 1.5);
  const uv = face.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const plainFlipped = plain.clone();
  plainFlipped.repeat.set(1, -1);
  plainFlipped.offset.set(0, 1);
  const photoBoards = photoSpots.map((s, i) => {
    const m = new Mesh(
      face,
      // Pulled towards the camera in depth, so the photo never shimmers against the board 7 cm behind it,
      // however far away the board is.
      new MeshStandardMaterial({
        map: plainFlipped,
        emissiveMap: plainFlipped,
        emissive: new Color(1, 1, 1),
        emissiveIntensity: 0.6,
        roughness: 0.8,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    m.name = `hoarding-photo-${i}`;
    m.position.set(s.pos[0], s.pos[1] + 1.8, s.pos[2]);
    m.rotation.set(0, s.yaw, 0);
    m.translateZ(0.07);
    group.add(m);
    return m;
  });

  const steps = Array.from({ length: 6 }, (_, i) => new BoxGeometry(30, i + 1, 2).translate(0, (i + 1) / 2, 5 - 2 * i));
  group.add(instanced("grandstands", mergeGeometries(steps), new MeshStandardMaterial({ color: new Color("#4a4d52"), roughness: 0.9 }), "stands", l.stands));

  const trunk = tint(new CylinderGeometry(0.25, 0.35, 4, 5).translate(0, 2, 0).toNonIndexed(), new Color("#2b2420"));
  const canopy = tint(new IcosahedronGeometry(3, 0).translate(0, 6.6, 0), new Color("#1f2a22"));
  const trees = addChunks(chunked("trees", mergeGeometries([trunk, canopy]), new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }), "trees", l.trees));
  const shade = new Color();
  const random = rng(3);
  for (const chunk of trees) for (let i = 0; i < chunk.count; i++) chunk.setColorAt(i, shade.setScalar(0.75 + 0.5 * random()));

  const dust = new BufferGeometry();
  dust.setAttribute("position", new Float32BufferAttribute(l.dust.flat(), 3));
  const seeds = rng(5);
  dust.setAttribute("aSeed", new Float32BufferAttribute(l.dust.map(() => seeds()), 1));
  const dustLight = new PointsMaterial({ color: new Color("#ffe2b0"), size: 0.07, sizeAttenuation: true, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false });
  drifting(dustLight);
  const motes = new Points(dust, dustLight);
  motes.name = "dust";
  // The motes wander up to a metre from where the layout put them.
  motes.frustumCulled = false;
  group.add(motes);

  return {
    group,
    photoBoards,
    lamps: { heads: lampLight, pools: poolLight },
    dust: dustLight,
    heads: l.towers.map((s): Vec3 => [s.pos[0] + LAMP_REACH * Math.sin(s.yaw), s.pos[1] + HEAD_HEIGHT, s.pos[2] + LAMP_REACH * Math.cos(s.yaw)]),
    update(camera) {
      for (const c of chunks) {
        const s = c.boundingSphere!;
        c.visible = Math.hypot(s.center.x - camera[0], s.center.y - camera[1], s.center.z - camera[2]) - s.radius < FOG.far;
      }
      for (const b of photoBoards) {
        const p = b.position;
        b.visible = Math.hypot(p.x - camera[0], p.y - camera[1], p.z - camera[2]) - BOARD_REACH < FOG.far;
      }
    },
  };
}
