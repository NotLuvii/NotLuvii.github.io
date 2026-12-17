import { Group, InstancedMesh, Mesh, type MeshBasicMaterial, type MeshStandardMaterial, Points, type PointsMaterial, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { GRADES } from "../src/lap/look/grade";
import { PATH } from "../src/lap/path";
import { buildWorld } from "../src/lap/world";
import { buildMist, flicker, MIST_HEIGHTS } from "../src/lap/world/air";

describe("the floodlights' flicker", () => {
  const LAMPS = 200;

  it("leaves at least 85% of the lamps steady at any moment, and never dims one below 35%", () => {
    for (let t = 0; t < 60; t += 0.37) {
      let steady = 0;
      for (let id = 0; id < LAMPS; id++) {
        const f = flicker(id, t);
        expect(f).toBeGreaterThanOrEqual(0.35);
        expect(f).toBeLessThanOrEqual(1);
        if (f === 1) steady++;
      }
      expect(steady / LAMPS, `t ${t}`).toBeGreaterThanOrEqual(0.85);
    }
  });

  it("dips some lamps within ten seconds", () => {
    let dipped = 0;
    for (let id = 0; id < LAMPS; id++) for (let t = 0; t < 10; t += 1 / 30) if (flicker(id, t) < 0.8) {
      dipped++;
      break;
    }
    expect(dipped).toBeGreaterThan(0);
  });
});

describe("the mist", () => {
  it("is three layers just off the ground, which write no depth", () => {
    const mist = buildMist();
    expect(mist).toBeInstanceOf(Group);
    expect(MIST_HEIGHTS).toEqual([0.3, 0.8, 1.5]);
    MIST_HEIGHTS.forEach((h, i) => {
      const layer = mist.getObjectByName(`mist-${i}`) as Mesh;
      expect(layer, `mist-${i}`).toBeInstanceOf(Mesh);
      expect(layer.position.y).toBe(h);
      const m = layer.material as ShaderMaterial;
      expect(m.depthWrite).toBe(false);
      expect(m.transparent).toBe(true);
    });
  });
});

describe("the world's air", () => {
  const world = buildWorld("med");
  const named = <T>(name: string) => world.group.getObjectByName(name) as T;

  it("keeps the mist under the camera as the lap moves, and after a jump", () => {
    const mist = named<Group>("mist");
    for (const [t, move] of [[0.3, "update"], [0.8, "reset"]] as const) {
      if (move === "update") world.update(t, 0);
      else world.reset(t);
      const [x, , z] = PATH(t).pos;
      expect(mist.position.x).toBeCloseTo(x, 6);
      expect(mist.position.z).toBeCloseTo(z, 6);
    }
  });

  it("sets the sky, the stars, the dust, the mist and the lamps to the mood and the clock", () => {
    const g = GRADES["vehicle-counter"];
    world.mood(g, 12.5);
    const sky = (named<Mesh>("sky").material as ShaderMaterial).uniforms;
    expect(sky.uTime.value).toBe(12.5);
    expect(sky.uClouds.value).toBe(g.air.clouds);
    const stars = (named<Points>("stars").material as ShaderMaterial).uniforms;
    expect(stars.uTime.value).toBe(12.5);
    expect(stars.uClouds.value).toBe(g.air.clouds);
    const dust = named<Points>("dust").material as PointsMaterial & { userData: { uniforms: Record<string, { value: number }> } };
    expect(dust.color.toArray()).toEqual(g.lamp);
    expect(dust.userData.uniforms.uTime.value).toBe(12.5);
    expect(dust.opacity).toBeGreaterThan((named<Points>("dust").material as PointsMaterial).opacity * 0);
    for (let i = 0; i < 3; i++) {
      const u = (named<Mesh>(`mist-${i}`).material as ShaderMaterial).uniforms;
      expect(u.uTime.value).toBe(12.5);
      expect(u.uMist.value).toBe(g.air.mist);
    }
    for (const name of ["light-heads", "light-pools"]) {
      const m = named<InstancedMesh>(name).material as (MeshStandardMaterial | MeshBasicMaterial) & { userData: { uniforms: Record<string, { value: number }> } };
      expect(m.userData.uniforms.uTime.value, name).toBe(12.5);
    }
  });

  it("lets the drizzle fall on smoothly through a chapter change, however long the page has been open", () => {
    const dust = named<Points>("dust").material as PointsMaterial & { userData: { uniforms: Record<string, { value: number }> } };
    const fallen = () => dust.userData.uniforms.uFallen.value;
    const dry = GRADES["resume-analyzer"];
    const rain = GRADES["vehicle-counter"];
    const frame = 1 / 30;
    // Ten minutes in, the reader scrolls from a dry chapter into the rain and back, a frame at a time: each
    // frame the drizzle falls on by at most that frame's fall, and never climbs.
    world.mood(dry, 600);
    let t = 600;
    for (const g of [dry, rain, rain, dry, dry]) {
      const before = fallen();
      t += frame;
      world.mood(g, t);
      expect(fallen(), `${g === rain ? "into" : "out of"} the rain`).toBeGreaterThanOrEqual(before);
      expect(fallen() - before).toBeLessThanOrEqual(g.air.fall * frame + 1e-9);
    }
  });

  it("thickens the dust with the mood: more in the rain than on a clear night", () => {
    const opacity = () => (named<Points>("dust").material as PointsMaterial).opacity;
    world.mood(GRADES["scam-detection"], 0);
    const clear = opacity();
    world.mood(GRADES["vehicle-counter"], 0);
    expect(opacity()).toBeGreaterThan(clear);
  });
});
