import { Color, DirectionalLight, HemisphereLight, InstancedMesh, MathUtils, Mesh, MeshStandardMaterial, type Object3D, PerspectiveCamera, Points, type PointsMaterial, type ShaderMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { lap, more } from "../src/content";
import { globalT } from "../src/lap/chapters";
import { circuit, PIT_LANE, TRACK_WIDTH } from "../src/lap/circuit";
import { LANDMARKS } from "../src/lap/landmarks";
import { PATH } from "../src/lap/path";
import { buildWorld } from "../src/lap/world";
import { place } from "../src/lap/world/placement";

const stops = lap.stops.map((s) => s.id);
const of = (stop: string) => LANDMARKS.filter((l) => l.stop === stop);

describe("the landmarks", () => {
  it("gives every chapter at least one, in lap order", () => {
    for (const s of stops) expect(of(s).length, s).toBeGreaterThan(0);
    expect(LANDMARKS.map((l) => stops.indexOf(l.stop))).toEqual([...LANDMARKS.map((l) => stops.indexOf(l.stop))].sort((a, b) => a - b));
  });

  it("puts a screen in Sector 1, a timing tower and a screen in Sector 2, a camera bridge in Sector 3", () => {
    const kinds = (s: string) => of(s).filter((l) => ["screen", "tower", "bridge"].includes(l.kind)).map((l) => l.kind).sort();
    expect(kinds("scam-detection")).toEqual(["screen"]);
    expect(kinds("resume-analyzer")).toEqual(["screen", "tower"]);
    expect(kinds("vehicle-counter")).toEqual(["bridge"]);
  });

  it("Sector 2's screen and tower share the reading shot, clear of each other, the panel and the map", () => {
    // In a 16:10 window, as wide as a desktop's: the text panel covers the left of the frame (x < −0.2), the
    // map and the chapter list its bottom-right corner (x > 0.65, y < −0.53), the HUD its top (y > 0.85).
    // From 0.4 to 0.64 the shot holds on the tower; after that the camera turns for the next corner.
    for (const local of [0.4, 0.5, 0.58, 0.64]) {
      const pose = PATH(globalT(stops.indexOf("resume-analyzer"), local));
      const camera = new PerspectiveCamera(pose.fov, 16 / 10, 0.1, 2000);
      camera.position.set(...pose.pos);
      camera.lookAt(...pose.look);
      camera.rotateZ(MathUtils.degToRad(pose.roll));
      camera.updateMatrixWorld();
      const rect = (kind: string) => {
        const l = of("resume-analyzer").find((l) => l.kind === kind)!;
        const { position, yaw } = place(l, "reader");
        const [w, h, d] = l.size;
        const xs: number[] = [];
        const ys: number[] = [];
        for (const x of [-w / 2, w / 2])
          for (const y of [0, l.height + h])
            for (const z of [-d / 2, d / 2]) {
              const p = new Vector3(x, y, z).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(new Vector3(...position)).project(camera);
              expect(p.z, `${kind} in front at ${local}`).toBeLessThan(1);
              xs.push(p.x);
              ys.push(p.y);
            }
        return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
      };
      const [tower, screen] = [rect("tower"), rect("screen")];
      const at = `${local}: ${JSON.stringify({ tower, screen })}`;
      expect(screen.left, at).toBeGreaterThan(-0.2);
      expect(screen.right, at).toBeLessThan(1);
      expect(screen.top, at).toBeLessThan(0.85);
      expect(screen.bottom, at).toBeGreaterThan(-1);
      expect(screen.right < 0.65 || screen.bottom > -0.53, `clear of the map: ${at}`).toBe(true);
      const apart = tower.right < screen.left || screen.right < tower.left || tower.top < screen.bottom || screen.top < tower.bottom;
      expect(apart, `apart: ${at}`).toBe(true);
    }
  });

  it("the path's screen is Sector 1's", () => {
    const screen = of("scam-detection").find((l) => l.kind === "screen")!;
    const middle = circuit.at(screen.u, screen.side, screen.height + screen.size[1] / 2);
    const k = PATH(globalT(stops.indexOf("scam-detection"), 0.5));
    expect(Math.hypot(k.look[0] - middle[0], k.look[1] - middle[1], k.look[2] - middle[2])).toBeLessThan(1);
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

describe("the world", () => {
  const world = buildWorld("med");
  const all: Object3D[] = [];
  world.group.traverse((o) => all.push(o));
  const meshes = all.filter((o): o is Mesh => o instanceof Mesh);
  const named = (name: string) => world.group.getObjectByName(name)!;

  it("has the road, its edge lines, kerbs at the corners, the racing line and a box per landmark", () => {
    for (const name of ["road", "pit-lane", "edge-lines", "ground", "racing-line", "speed-trace"]) expect(named(name), name).toBeInstanceOf(Mesh);
    const kerbs = named("kerbs");
    expect(kerbs).toBeInstanceOf(InstancedMesh);
    expect((kerbs as InstancedMesh).count).toBeGreaterThan(50);
    expect(meshes.filter((m) => m.name.startsWith("landmark:"))).toHaveLength(LANDMARKS.length);
  });

  it("faces the road, the pit lane, the edge lines and the racing line up, so they're seen from above", () => {
    // Each triangle's facing from its corners' order, as back-face culling sees it.
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (const name of ["road", "pit-lane", "edge-lines", "racing-line"]) {
      const g = (named(name) as Mesh).geometry;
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

  it("is lit by one sky light and one moon", () => {
    expect(all.filter((o) => o instanceof HemisphereLight)).toHaveLength(1);
    const moon = all.filter((o): o is DirectionalLight => o instanceof DirectionalLight);
    expect(moon).toHaveLength(1);
    expect(moon[0].color.getHexString()).toBe("9fb3ff");
  });

  it("textures the asphalt the same way on every visit", () => {
    const tex = (m: Object3D) => ((m as Mesh).material as MeshStandardMaterial).map!;
    const one = (tex(named("road")).image as { data: Uint8Array }).data;
    const two = (tex(buildWorld("med").group.getObjectByName("road")!).image as { data: Uint8Array }).data;
    expect(one.length).toBe(256 * 256 * 4);
    expect(Buffer.from(one).equals(Buffer.from(two))).toBe(true);
    expect(new Set(one).size).toBeGreaterThan(8);
  });

  it("puts the night sky and its stars around the camera, beyond the fog, behind everything", () => {
    const sky = named("sky") as Mesh;
    const stars = named("stars") as Points;
    expect((sky.material as ShaderMaterial).fog).toBe(false);
    expect((stars.material as PointsMaterial).fog).toBe(false);
    expect((sky.material as ShaderMaterial).depthWrite).toBe(false);
    expect(sky.renderOrder).toBeLessThan(0);
    for (const t of [0, 0.3, 0.77]) {
      world.update(t, 0);
      sky.updateWorldMatrix(true, true);
      const camera = new Vector3(...PATH(t).pos);
      expect(sky.position.distanceTo(camera)).toBeLessThan(1e-6);
      expect(new Vector3().setFromMatrixPosition(stars.matrixWorld).distanceTo(camera)).toBeLessThan(1e-6);
    }
    // Inside the camera's far plane (1000 m), all the way round.
    sky.geometry.computeBoundingSphere();
    expect(sky.geometry.boundingSphere!.radius).toBeLessThan(1000);
  });

  it("puts every star above 15° and keeps the count fixed", () => {
    const pos = (named("stars") as Points).geometry.getAttribute("position");
    expect(pos.count).toBe(900);
    const p = new Vector3();
    for (let i = 0; i < pos.count; i++) expect(Math.asin(p.fromBufferAttribute(pos, i).normalize().y)).toBeGreaterThan((15 * Math.PI) / 180 - 1e-9);
  });

  it("keeps the signal colour for the racing line and the speed trace", () => {
    const signal = new Color(0xd4ff3a);
    const isSignal = (c?: Color) => !!c && c.getHex() === signal.getHex();
    const allowed = new Set(["racing-line", "speed-trace", "speed-trace-hairlines"]);
    for (const o of all) {
      if (allowed.has(o.name)) continue;
      const mat = (o as Mesh).material as MeshStandardMaterial & { uniforms?: Record<string, { value: unknown }> } | undefined;
      if (!mat) continue;
      expect(isSignal(mat.color), o.name).toBe(false);
      expect(isSignal(mat.emissive), o.name).toBe(false);
      for (const [k, u] of Object.entries(mat.uniforms ?? {})) if (u.value instanceof Color) expect(isSignal(u.value), `${o.name} ${k}`).toBe(false);
      const inst = o as InstancedMesh;
      if (inst.instanceColor) for (let i = 0; i < inst.count; i++) expect(isSignal(inst.getColorAt(i, new Color())), `${o.name} ${i}`).toBe(false);
    }
  });
});
