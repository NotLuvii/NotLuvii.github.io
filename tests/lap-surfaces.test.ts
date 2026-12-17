import { FloatType, type Mesh, RedFormat, RepeatWrapping, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { circuit } from "../src/lap/circuit";
import { GRADES } from "../src/lap/look/grade";
import { PATH } from "../src/lap/path";
import { buildWorld } from "../src/lap/world";
import { GLINT_LAMPS, racingLineTexture } from "../src/lap/world/surfaces";

describe("the racing line's texture", () => {
  it("holds the racing line's offset at the middle of every texel, and wraps round the lap", () => {
    const tex = racingLineTexture(512);
    expect(tex.format).toBe(RedFormat);
    expect(tex.type).toBe(FloatType);
    expect(tex.wrapS).toBe(RepeatWrapping);
    const data = tex.image.data as Float32Array;
    expect(data).toHaveLength(512);
    for (let i = 0; i < 512; i++) expect(data[i]).toBeCloseTo(circuit.line((i + 0.5) / 512), 4);
  });
});

describe("the road's lap coordinates", () => {
  const world = buildWorld("low");

  it("carry, at every vertex of the road and the pit lane, its lap position and its metres across", () => {
    for (const name of ["road", "pit-lane"]) {
      const mesh = world.group.getObjectByName(name) as Mesh;
      const pos = mesh.geometry.getAttribute("position");
      const lap = mesh.geometry.getAttribute("aLap");
      expect(lap, name).toBeDefined();
      expect(lap.count).toBe(pos.count);
      for (let i = 0; i < pos.count; i += 97) {
        const [x, , z] = circuit.at(lap.getX(i), lap.getY(i), 0);
        expect(Math.hypot(x - pos.getX(i), z - pos.getZ(i)), `${name} vertex ${i}`).toBeLessThan(1e-3);
      }
    }
  });
});

describe("the reflections' floodlights", () => {
  const world = buildWorld("low");
  const lamps = () => world.surfaces.uniforms.uLamps.value as Vector3[];

  it("are the six floodlight heads nearest the camera, as the lap moves and after a jump", () => {
    expect(lamps()).toHaveLength(GLINT_LAMPS);
    for (const [t, move] of [[0.2, "update"], [0.65, "reset"]] as const) {
      if (move === "update") world.update(t, 0);
      else world.reset(t);
      const camera = new Vector3(...PATH(t).pos);
      const all = world.surfaces.heads.map((h) => new Vector3(...h).distanceTo(camera)).sort((a, b) => a - b);
      const chosen = lamps().map((l) => l.distanceTo(camera)).sort((a, b) => a - b);
      chosen.forEach((d, i) => expect(d, `t ${t}, lamp ${i}`).toBeCloseTo(all[i], 6));
    }
  });

  it("sit on top of their towers, 16 m up", () => {
    for (const h of world.surfaces.heads) expect(h[1]).toBeGreaterThan(15);
  });

  it("take the mood's lamp colour, and the track its wetness", () => {
    const g = GRADES["vehicle-counter"];
    world.mood(g, 0);
    expect(world.surfaces.uniforms.uLampColor.value.toArray()).toEqual(g.lamp);
    expect(world.surfaces.uniforms.uWet.value).toBe(g.air.wet);
  });
});
