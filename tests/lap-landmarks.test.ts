import { DirectionalLight, HemisphereLight, InstancedMesh, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { lap, more } from "../src/content";
import { PIT_LANE, TRACK_WIDTH } from "../src/lap/circuit";
import { LANDMARKS } from "../src/lap/landmarks";
import { buildGreybox } from "../src/lap/world/greybox";

const stops = lap.stops.map((s) => s.id);
const of = (stop: string) => LANDMARKS.filter((l) => l.stop === stop);

describe("the landmarks", () => {
  it("gives every chapter at least one, in lap order", () => {
    for (const s of stops) expect(of(s).length, s).toBeGreaterThan(0);
    expect(LANDMARKS.map((l) => stops.indexOf(l.stop))).toEqual([...LANDMARKS.map((l) => stops.indexOf(l.stop))].sort((a, b) => a - b));
  });

  it("puts a screen, a tower or a bridge in each tool sector, exactly one", () => {
    for (const s of ["scam-detection", "resume-analyzer", "vehicle-counter"])
      expect(of(s).filter((l) => ["screen", "tower", "bridge"].includes(l.kind)), s).toHaveLength(1);
  });

  it("gives the pit lane a garage per project, labelled with its title, in content order, along the pit lane", () => {
    const garages = of("pit-lane").filter((l) => l.kind === "garage");
    expect(garages.map((g) => g.label)).toEqual(more.map((p) => p.title));
    for (const g of garages) {
      expect(g.u).toBeGreaterThanOrEqual(PIT_LANE.from);
      expect(g.u).toBeLessThanOrEqual(PIT_LANE.to);
      expect(g.side).toBeLessThan(PIT_LANE.side);
    }
  });

  it("starts at a gantry just past the line and finishes at one just before it", () => {
    expect(of("grid")[0]).toMatchObject({ kind: "gantry" });
    expect(of("grid")[0].u).toBeCloseTo(0.01, 2);
    expect(of("contact")[0]).toMatchObject({ kind: "finish" });
    expect(of("contact")[0].u).toBeCloseTo(0.99, 2);
  });

  it("keeps everything but gantries and bridges off the racing surface", () => {
    for (const l of LANDMARKS.filter((l) => !["gantry", "finish", "bridge"].includes(l.kind)))
      expect(Math.abs(l.side), `${l.stop} ${l.kind}`).toBeGreaterThan(TRACK_WIDTH / 2 + 1);
  });

  it("goes round the lap in chapter order: each chapter's landmarks come after the last one's", () => {
    for (let i = 1; i < stops.length; i++) {
      const before = Math.max(...of(stops[i - 1]).map((l) => l.u));
      const here = Math.min(...of(stops[i]).map((l) => l.u));
      expect(here, stops[i]).toBeGreaterThan(before);
    }
    for (let i = 1; i < LANDMARKS.length; i++) expect(LANDMARKS[i].u).toBeGreaterThanOrEqual(LANDMARKS[i - 1].u);
  });
});

describe("the grey-box world", () => {
  const world = buildGreybox();
  const all: Object3D[] = [];
  world.traverse((o) => all.push(o));
  const meshes = all.filter((o): o is Mesh => o instanceof Mesh);

  it("has the road, kerbs at the corners, the racing line and a box per landmark", () => {
    expect(world.getObjectByName("road")).toBeInstanceOf(Mesh);
    const kerbs = world.getObjectByName("kerbs");
    expect(kerbs).toBeInstanceOf(InstancedMesh);
    expect((kerbs as InstancedMesh).count).toBeGreaterThan(50);
    expect(world.getObjectByName("racing-line")).toBeInstanceOf(Mesh);
    expect(meshes.filter((m) => m.name.startsWith("landmark:"))).toHaveLength(LANDMARKS.length);
  });

  it("faces the road, the pit lane and the racing line up, so they're seen from above", () => {
    // Each triangle's facing from its corners' order, as back-face culling sees it.
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (const name of ["road", "pit-lane", "racing-line"]) {
      const g = (world.getObjectByName(name) as Mesh).geometry;
      const pos = g.getAttribute("position");
      const index = g.getIndex()!;
      for (let t = 0; t < index.count; t += 3 * 97) {
        a.fromBufferAttribute(pos, index.getX(t));
        b.fromBufferAttribute(pos, index.getX(t + 1));
        c.fromBufferAttribute(pos, index.getX(t + 2));
        const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        expect(n.y, `${name} triangle ${t / 3}`).toBeGreaterThan(0.99);
      }
    }
  });

  it("is lit by one sky light and one sun", () => {
    expect(all.filter((o) => o instanceof HemisphereLight)).toHaveLength(1);
    expect(all.filter((o) => o instanceof DirectionalLight)).toHaveLength(1);
  });

  it("is greys only, but for the racing line (its colour is tested with it)", () => {
    for (const m of meshes) {
      if (m.name === "racing-line") continue;
      const mat = m.material as MeshStandardMaterial;
      expect(mat).toBeInstanceOf(MeshStandardMaterial);
      const c = mat.color;
      expect(Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b), m.name).toBeLessThan(1e-6);
      expect(mat.emissive.getHex(), m.name).toBe(0);
    }
  });
});
