import { Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points, Sphere, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { circuit, CORNERS, PIT_LANE, TRACK_WIDTH } from "../src/lap/circuit";
import type { Vec3 } from "../src/lap/keyframes";
import { PATH } from "../src/lap/path";
import { buildDressing, EXTENTS, layout, obbDistance, type Kind, type Layout } from "../src/lap/world/dressing";
import { buildWorld } from "../src/lap/world";
import { FOG, pitCentre, PIT_RAMP } from "../src/lap/world/surface";

const L = layout(1);
const half = TRACK_WIDTH / 2;

/** The centreline and the pit lane's centre as points every metre, for distances from anywhere. */
const centreline = Array.from({ length: Math.ceil(circuit.length) }, (_, i) => circuit.at(i / Math.ceil(circuit.length), 0, 0));
const pitline = (() => {
  const from = PIT_LANE.from - PIT_RAMP;
  const to = PIT_LANE.to + PIT_RAMP;
  const n = Math.ceil((to - from) * circuit.length);
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = from + ((to - from) * i) / n;
    return circuit.at(u, pitCentre(u), 0);
  });
})();
const nearest = (line: Vec3[], kind: Kind, s: Layout[Kind][number]) => Math.min(...line.map(([x, , z]) => obbDistance(kind, s, [x, s.pos[1], z])));

const SOLID: Kind[] = ["barriers", "towers", "hoardings", "stands", "trees"];

describe("the trackside layout", () => {
  it("is the same on every visit", () => {
    expect(layout(1)).toEqual(L);
  });

  it("thins trees and dust with the tier, and never barriers, towers or hoardings", () => {
    const low = layout(0.45);
    const high = layout(1.6);
    for (const k of ["barriers", "towers", "hoardings", "stands", "pitWall"] as const) {
      expect(low[k].length, k).toBe(L[k].length);
      expect(high[k].length, k).toBe(L[k].length);
    }
    expect(low.trees.length).toBeLessThan(L.trees.length);
    expect(high.trees.length).toBeGreaterThan(L.trees.length);
    expect(low.dust.length).toBe(Math.round(2500 * 0.45));
    expect(L.dust.length).toBe(2500);
    expect(L.trees.length).toBeGreaterThan(500);
  });

  it("keeps everything off the track: over 6 m clear of its edges", () => {
    for (const kind of SOLID) for (const s of L[kind]) expect(nearest(centreline, kind, s), kind).toBeGreaterThan(half + 6);
  });

  it("keeps everything but the pit wall clear of the pit lane", () => {
    for (const kind of SOLID) for (const s of L[kind]) expect(nearest(pitline, kind, s), kind).toBeGreaterThan(4 + 5);
  });

  it("walls the pit lane on its track side, the length of the pits", () => {
    expect(L.pitWall.length).toBeGreaterThan(50);
    for (const s of L.pitWall) {
      const d = nearest(pitline, "pitWall", s);
      expect(d).toBeGreaterThan(4);
      expect(d).toBeLessThan(6);
    }
  });

  it("never puts anything in the camera's way", () => {
    for (let i = 0; i <= 4000; i++) {
      const p = PATH(i / 4000).pos;
      for (const kind of [...SOLID, "pitWall"] as Kind[])
        for (const s of L[kind]) {
          const r = Math.hypot(...EXTENTS[kind]) * s.scale;
          if (Math.abs(s.pos[0] - p[0]) > r + 2 || Math.abs(s.pos[2] - p[2]) > r + 2) continue;
          expect(obbDistance(kind, s, p), `${kind} at t ${i / 4000}`).toBeGreaterThan(1.5);
        }
    }
  });

  it("puts a light tower every 70 m, alternating sides, wherever there's room", () => {
    const towers = L.towers.map((s) => ({ s, ...where(s.pos) })).sort((a, b) => a.m - b.m);
    expect(towers.length).toBeGreaterThan(20);
    for (let i = 1; i < towers.length; i++) {
      const gap = towers[i].m - towers[i - 1].m;
      const steps = Math.round(gap / 70);
      expect(steps).toBeGreaterThanOrEqual(1);
      expect(Math.abs(gap - steps * 70)).toBeLessThanOrEqual(5);
      expect(Math.sign(towers[i].side) === Math.sign(towers[i - 1].side)).toBe(steps % 2 === 0);
    }
  });

  it("lights the track under every tower", () => {
    expect(L.pools.length).toBe(L.towers.length);
    for (const p of L.pools) expect(nearest(centreline, "pools", p)).toBeLessThan(half);
  });

  it("puts three hoardings on the outside of every corner, and four photo boards facing the grid", () => {
    for (const c of CORNERS) {
      const outside = -Math.sign(circuit.curvature(c.u));
      const here = L.hoardings.filter((s) => {
        const w = where(s.pos);
        return Math.abs(w.m - c.u * circuit.length) < 40 && Math.sign(w.side) === outside;
      });
      expect(here.length, c.name).toBe(3);
    }
    expect(L.hoardings.length).toBe(CORNERS.length * 3 + 4);
  });

  it("turns the four boards on the main straight back towards the grid, where the lap starts", () => {
    for (const s of L.hoardings.slice(CORNERS.length * 3)) {
      const { m } = where(s.pos);
      const tangent = circuit.tangent(m / circuit.length);
      const centre = circuit.at(m / circuit.length, 0, 0);
      const normal = [Math.sin(s.yaw), Math.cos(s.yaw)];
      const toTrack = [centre[0] - s.pos[0], centre[2] - s.pos[2]];
      expect(normal[0] * toTrack[0] + normal[1] * toTrack[1]).toBeGreaterThan(0);
      expect(normal[0] * tangent[0] + normal[1] * tangent[2]).toBeLessThan(-0.5);
    }
  });

  it("raises grandstands along the main straight and outside turn 1", () => {
    expect(L.stands.length).toBe(5);
    const t1 = CORNERS[0];
    const nearT1 = L.stands.filter((s) => Math.abs(where(s.pos).m - t1.u * circuit.length) < 60);
    expect(nearT1).toHaveLength(2);
  });

  it("keeps the trees near enough to the track for the fog to show them", () => {
    for (const s of L.trees) expect(Math.min(...centreline.map(([x, , z]) => Math.hypot(x - s.pos[0], z - s.pos[2])))).toBeLessThanOrEqual(221);
  });

  it("fills the floodlights with dust, and nowhere else", () => {
    for (const d of L.dust) {
      const nearestPool = Math.min(...L.pools.map((p) => Math.hypot(p.pos[0] - d[0], p.pos[2] - d[2])));
      expect(nearestPool).toBeLessThan(10);
      expect(d[1]).toBeGreaterThan(0);
      expect(d[1]).toBeLessThan(10);
    }
  });
});

const CHUNKED = ["barriers", "pit-wall", "trees"];
/** True if any of a sphere is nearer the camera than the fog's far edge. */
const seen = (s: Sphere, at: Vector3) => s.center.distanceTo(at) - s.radius < FOG.far;

describe("the trackside dressing", () => {
  const d = buildDressing(L);
  const all: (Mesh | Points)[] = [];
  d.group.traverse((o) => (o instanceof Mesh || o instanceof Points) && all.push(o));

  it("the new screen displaces no boards: every photo keeps its board, and the lights and trees stay", () => {
    // Counts before Sector 2's screen stood beside the timing tower (Phase 4b's layout at density 1).
    expect(L.hoardings).toHaveLength(28);
    expect(L.towers.length).toBeGreaterThanOrEqual(Math.floor(31 * 0.95));
    expect(L.trees.length).toBeGreaterThanOrEqual(Math.floor(700 * 0.95));
  });

  it("draws each kind in one call, with twelve photo boards of their own", () => {
    const photo = all.filter((o) => o.name.startsWith("hoarding-photo-"));
    expect(photo).toHaveLength(12);
    expect(d.photoBoards).toEqual(photo);
    const rest = all.filter((o) => !photo.includes(o) && !CHUNKED.includes(o.name));
    expect(rest.filter((o) => o instanceof Points).map((o) => o.name)).toEqual(["dust"]);
    for (const o of rest.filter((o) => !(o instanceof Points))) expect(o, o.name).toBeInstanceOf(InstancedMesh);
    expect(new Set(rest.map((o) => o.name)).size).toBe(rest.length);
  });

  it("draws what runs the length of the lap in neighbourhoods, so the unseen ones cost nothing", () => {
    for (const [name, kind] of [["barriers", "barriers"], ["pit-wall", "pitWall"], ["trees", "trees"]] as const) {
      const chunks = all.filter((o) => o.name === name) as InstancedMesh[];
      expect(chunks.length, name).toBeGreaterThan(1);
      expect(chunks.reduce((n, c) => n + c.count, 0), name).toBe(L[kind].length);
      for (const c of chunks) {
        expect(c).toBeInstanceOf(InstancedMesh);
        expect(c.boundingSphere!.radius, name).toBeLessThanOrEqual(130);
      }
    }
  });

  it("hides the photo boards the fog hides, wherever the camera is", () => {
    d.group.updateMatrixWorld(true);
    for (const t of [0, 0.2, 0.45, 0.7, 0.85, 1]) {
      const at = new Vector3(...PATH(t).pos);
      d.update(PATH(t).pos);
      for (const b of d.photoBoards) {
        b.geometry.computeBoundingSphere();
        const s = b.geometry.boundingSphere!.clone().applyMatrix4(b.matrixWorld);
        expect(b.visible, `${b.name} at t ${t}`).toBe(seen(s, at));
      }
      expect(d.photoBoards.some((b) => !b.visible), `t ${t}`).toBe(true);
    }
  });

  it("hides the neighbourhoods the fog hides, wherever the camera is", () => {
    const chunks = all.filter((o) => CHUNKED.includes(o.name)) as InstancedMesh[];
    for (const t of [0, 0.2, 0.45, 0.7, 0.85, 1]) {
      const at = new Vector3(...PATH(t).pos);
      d.update(PATH(t).pos);
      for (const c of chunks) expect(c.visible, `${c.name} at t ${t}`).toBe(seen(c.boundingSphere!, at));
      expect(chunks.some((c) => c.visible)).toBe(true);
      expect(chunks.some((c) => !c.visible)).toBe(true);
    }
  });

  it("gives the photo boards a 2:1 face with its picture the right way up", () => {
    for (const b of d.photoBoards) {
      const uv = b.geometry.getAttribute("uv");
      const xs = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
      const ys = Array.from({ length: uv.count }, (_, i) => uv.getY(i));
      expect(Math.min(...xs)).toBe(0);
      expect(Math.max(...xs)).toBe(1);
      expect(Math.min(...ys)).toBe(0);
      expect(Math.max(...ys)).toBe(1);
      b.geometry.computeBoundingBox();
      const size = b.geometry.boundingBox!.max.clone().sub(b.geometry.boundingBox!.min);
      expect(size.x / size.y).toBeCloseTo(2, 6);
    }
  });

  it("is a group the world can hold", () => {
    expect(d.group).toBeInstanceOf(Group);
    expect(d.group.name).toBe("dressing");
  });
});

/** Where a point is along the lap (metres) and across it (metres right of the centreline). */
function where(p: Vec3): { m: number; side: number } {
  let best = 0;
  let bestD = Infinity;
  centreline.forEach(([x, , z], i) => {
    const d = (x - p[0]) ** 2 + (z - p[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  const u = best / centreline.length;
  const t = circuit.tangent(u);
  const [x, , z] = centreline[best];
  const side = (p[0] - x) * -t[2] + (p[2] - z) * t[0];
  return { m: (best / centreline.length) * circuit.length, side };
}

describe("the world's trackside", () => {
  it("shows only the neighbourhoods the fog lets through, as the lap moves and after a jump", () => {
    const world = buildWorld("low");
    const chunks: InstancedMesh[] = [];
    world.group.traverse((o) => o instanceof InstancedMesh && CHUNKED.includes(o.name) && chunks.push(o));
    expect(chunks.length).toBeGreaterThan(3);
    for (const [t, move] of [[0.3, "update"], [0.8, "reset"], [0.05, "update"]] as const) {
      if (move === "update") world.update(t, 0);
      else world.reset(t);
      const at = new Vector3(...PATH(t).pos);
      for (const c of chunks) expect(c.visible, `${c.name} at t ${t}`).toBe(seen(c.boundingSphere!, at));
    }
  });
});

describe("the world's mood", () => {
  it("lights the floodlights and their pools in the chapter's lamp colour", async () => {
    const { GRADES } = await import("../src/lap/look/grade");
    const world = buildWorld("low");
    const heads = world.group.getObjectByName("light-heads") as InstancedMesh;
    const pools = world.group.getObjectByName("light-pools") as InstancedMesh;
    for (const id of ["vehicle-counter", "scam-detection"] as const) {
      world.mood(GRADES[id], 0);
      expect((heads.material as MeshStandardMaterial).emissive.toArray(), id).toEqual(GRADES[id].lamp);
      expect((pools.material as MeshBasicMaterial).color.toArray(), id).toEqual(GRADES[id].lamp);
    }
  });
});
