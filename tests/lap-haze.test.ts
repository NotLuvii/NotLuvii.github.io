import { Matrix4, PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { cornersOn, hazeOn, insideOf, plumesOf, PLUMES } from "../src/lap/look/haze";

const still = { at: [0, 0, 0] as [number, number, number], turn: 0, wind: [0, 0, 1] as [number, number, number], engine: 1, brakes: 0 };

describe("heat haze", () => {
  it("rises behind the two exhausts, back along the car, and widens", () => {
    const [l, r] = plumesOf(still);
    expect(l.from[0]).toBeCloseTo(-r.from[0]);
    for (const p of [l, r]) {
      expect(p.to[2]).toBeLessThan(p.from[2] - 0.8);
      expect(p.to[1]).toBeGreaterThan(p.from[1]);
      expect(p.wide[1]).toBeGreaterThan(p.wide[0]);
      expect(p.power).toBe(1);
    }
  });

  it("goes with the air: up past a car that falls, and round with one that turns", () => {
    const up = plumesOf({ ...still, wind: [0, 1, 0.1] })[0];
    expect(up.to[1] - up.from[1]).toBeGreaterThan(plumesOf(still)[0].to[1] - plumesOf(still)[0].from[1]);
    const round = plumesOf({ ...still, turn: Math.PI })[0];
    expect(round.to[2]).toBeGreaterThan(round.from[2]);
  });

  it("stands over the front brakes only while they glow, and nowhere with the engine off", () => {
    expect(plumesOf(still).slice(2).every((p) => p.power === 0)).toBe(true);
    expect(plumesOf({ ...still, brakes: 1 }).slice(2).every((p) => p.power > 0.5)).toBe(true);
    expect(plumesOf({ ...still, engine: 0 }).every((p) => p.power === 0)).toBe(true);
    expect(plumesOf(still)).toHaveLength(PLUMES);
  });

  it("is laid on the picture where the camera sees it, and not when it is behind the lens", () => {
    const camera = new PerspectiveCamera(50, 1.6, 0.1, 100);
    camera.position.set(4, 1, 0);
    camera.lookAt(0, 0.6, -1);
    camera.updateMatrixWorld();
    const [a] = hazeOn(plumesOf(still), camera);
    expect(a.from.x).toBeGreaterThan(0);
    expect(a.from.x).toBeLessThan(1);
    expect(a.from.w).toBeGreaterThan(3);
    expect(a.power).toBe(1);
    camera.lookAt(9, 1, 0);
    camera.updateMatrixWorld();
    expect(hazeOn(plumesOf(still), camera)[0].power).toBe(0);
  });

  it("knows where a recording is in the picture, from either side, so that it bends none of it", () => {
    const camera = new PerspectiveCamera(50, 1.6, 0.1, 100);
    for (const z of [6, -6]) {
      camera.position.set(1, 0.4, z);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const at = cornersOn({ at: new Matrix4(), half: [1.6, 1] }, camera)!;
      expect(insideOf(at, 0.5, 0.5), `${z}`).toBe(true);
      for (const [x, y] of [[0.02, 0.5], [0.98, 0.5], [0.5, 0.02], [0.5, 0.98]]) expect(insideOf(at, x, y), `${z} ${x} ${y}`).toBe(false);
    }
    // One the lens is beside or before has no place in the picture.
    camera.position.set(0, 0, 0.2);
    camera.lookAt(5, 0, 0.2);
    camera.updateMatrixWorld();
    expect(cornersOn({ at: new Matrix4(), half: [1.6, 1] }, camera)).toBeUndefined();
  });
});
