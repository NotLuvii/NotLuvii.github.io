import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { lap, more } from "../src/content";
import { leader, toScreen } from "../src/lap/pins";
import { PROJECTS } from "../src/lap/projects";
import { OPEN } from "../src/lap/set/car";

describe("the lines from the skills to the car's parts", () => {
  // A camera at the origin looking down −z, 90° fov, 1000 × 500.
  const cam = new PerspectiveCamera(90, 2, 0.1, 100);
  cam.updateMatrixWorld();

  it("puts a point straight ahead at the centre, and one behind out of view", () => {
    expect(toScreen([0, 0, -10], cam, 1000, 500)).toMatchObject({ x: 500, y: 250, front: true });
    expect(toScreen([0, 0, 10], cam, 1000, 500).front).toBe(false);
    expect(toScreen([0, 2, -10], cam, 1000, 500).y).toBeLessThan(250);
  });

  it("go only to parts the car has", () => {
    const has = [...Object.keys(OPEN), "tub", "suspension"];
    for (const { part } of [...lap.car.skills, ...Object.values(lap.car.why), ...Object.values(lap.car.whyPit)]) expect(has, part).toContain(part);
  });

  it("every project after the first says why its part is out", () => {
    expect(more.length).toBe(PROJECTS.length);
    expect(Object.keys(lap.car.whyPit)).toEqual(PROJECTS.slice(1).map((p) => p.title));
  });

  it("leaves a label from the side that faces the part, never across its words", () => {
    const box = { left: 100, right: 300, top: 200, bottom: 260 };
    const start = (d: string) => d.match(/^M([\d.-]+) ([\d.-]+)/)!.slice(1).map(Number);
    expect(start(leader(box, { x: 700, y: 400 }))[0]).toBeGreaterThan(300);
    expect(start(leader(box, { x: 20, y: 400 }))[0]).toBeLessThan(100);
    expect(start(leader(box, { x: 200, y: 20 }))).toEqual([200, 192]);
    expect(start(leader(box, { x: 200, y: 600 }))).toEqual([200, 268]);
  });
});
