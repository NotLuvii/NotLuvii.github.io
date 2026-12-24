import { describe, expect, it } from "vitest";
import { BACK, HIGH, lineAt, ON, type Course } from "../src/lap/set/racing-line";

const road: Course = { bends: [7, -5], fallen: 0, up: 0, free: 0, time: 0 };
const all = (o: Course) => Array.from({ length: 400 }, (_, i) => lineAt(-BACK + ((BACK + ON) * i) / 399, o));
const step = (o: Course) => {
  const p = all(o);
  return Math.max(...p.slice(1).map((q, i) => Math.hypot(...q.map((v, a) => v - p[i][a]))));
};

describe("the racing line", () => {
  it("passes under the car, and comes round to it on the road from both ends", () => {
    for (const s of [-1.9, 0, 1.9]) expect(lineAt(s, road)[0]).toBeCloseTo(0, 6);
    for (const p of all(road)) expect(p[1]).toBeCloseTo(HIGH, 6);
    expect(lineAt(-BACK, road)[0]).toBeCloseTo(7, 6);
    expect(lineAt(ON, road)[0]).toBeCloseTo(-5, 6);
  });
  it("trails above the car as it falls: up to the road it left, and back along that", () => {
    const falls = { ...road, fallen: 12 };
    expect(lineAt(-6, falls)[1]).toBeGreaterThan(5);
    expect(Math.abs(lineAt(-6, falls)[2])).toBeLessThan(0.8);
    const [, y, z] = lineAt(-28, falls);
    expect(y).toBeGreaterThan(10.5);
    expect(y).toBeLessThan(12.2);
    expect(z).toBeLessThan(-14);
    const far = { ...road, fallen: Infinity, up: 1 };
    expect(lineAt(-10, far)[1]).toBeCloseTo(10 + HIGH, 6);
  });
  it("comes down after the car as it lands, never through the road", () => {
    let was = Infinity;
    for (const up of [1, 0.7, 0.4, 0.1, 0, -0.1, 0]) {
      const o = { ...road, fallen: Infinity, up };
      const y = lineAt(-10, o)[1];
      if (up >= 0.1) expect(y).toBeLessThan(was);
      was = y;
      for (const p of all(o)) expect(p[1]).toBeGreaterThanOrEqual(HIGH - 1e-9);
    }
    expect(lineAt(-10, { ...road, fallen: Infinity })).toEqual(lineAt(-10, road));
  });
  it("is one line, never broken, whatever the car does", () => {
    const even = (BACK + ON) / 399;
    for (const fallen of [0, 0.5, 3, 20, Infinity]) for (const up of [0, 0.5, 1]) for (const free of [0, 0.5, 1]) expect(step({ ...road, fallen, up, free, time: 7 }), `${fallen} ${up} ${free}`).toBeLessThan(even * 2.2);
  });
  it("winds through the air where the car floats, under it and clear of it", () => {
    const o = { ...road, fallen: Infinity, free: 1, time: 3 };
    for (let s = -2.3; s <= 2.3; s += 0.1) expect(lineAt(s, o)[1]).toBeLessThan(-0.15);
    const ys = all(o).map((p) => p[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(2);
  });
});
