import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { circuit } from "../src/lap/circuit";
import { counterText, kmh, mapPath } from "../src/lap/hud";

describe("the chapter counter", () => {
  it("names the stop and counts it out of seven", () => {
    expect(counterText(0)).toBe("Grid · 1 / 7");
    expect(counterText(1)).toBe("Sector 1 · 2 / 7");
    expect(counterText(6)).toBe(`${lap.stops[6].label} · 7 / 7`);
  });
});

describe("the track map", () => {
  const outline = Array.from({ length: 400 }, (_, i) => {
    const p = circuit.at(i / 400, 0, 0);
    return [p[0], p[2]] as [number, number];
  });

  it("fits every point inside the padded square", () => {
    const { project } = mapPath(outline, 160, 12);
    for (const p of outline) {
      const [x, y] = project(p);
      expect(x).toBeGreaterThanOrEqual(12 - 1e-9);
      expect(x).toBeLessThanOrEqual(148 + 1e-9);
      expect(y).toBeGreaterThanOrEqual(12 - 1e-9);
      expect(y).toBeLessThanOrEqual(148 + 1e-9);
    }
  });

  it("keeps the circuit's shape: one scale for both axes, and the long side fills the square", () => {
    const { project } = mapPath([[0, 0], [100, 0], [100, 400], [0, 400]], 160, 12);
    expect(project([100, 0])[0] - project([0, 0])[0]).toBeCloseTo(34, 9);
    expect(project([0, 400])[1] - project([0, 0])[1]).toBeCloseTo(136, 9);
    expect(project([50, 200])).toEqual([80, 80]);
  });

  it("draws the outline as one closed path through the projected points", () => {
    const { d, project } = mapPath([[0, 0], [10, 0], [10, 10]], 100, 10);
    const [x0, y0] = project([0, 0]);
    expect(d.startsWith(`M${x0.toFixed(1)} ${y0.toFixed(1)}`)).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d.match(/L/g)).toHaveLength(2);
  });
});

describe("the speed readout", () => {
  it("is 0 at rest, the same either way, and tops out at 360", () => {
    expect(kmh(0)).toBe(0);
    expect(kmh(-0.05)).toBe(kmh(0.05));
    expect(kmh(1e6)).toBe(360);
    expect(kmh(-1e6)).toBe(360);
  });

  it("never drops as the speed grows, and gives whole numbers", () => {
    let last = 0;
    for (let v = 0; v <= 0.2; v += 0.0005) {
      const k = kmh(v);
      expect(Number.isInteger(k)).toBe(true);
      expect(k).toBeGreaterThanOrEqual(last);
      last = k;
    }
  });

  it("reads about 200 km/h for a steady scroll through one chapter in 4 s", () => {
    expect(kmh(1 / lap.stops.length / 4)).toBeGreaterThanOrEqual(190);
    expect(kmh(1 / lap.stops.length / 4)).toBeLessThanOrEqual(210);
  });

  it("never shows nonsense for a broken input", () => {
    expect(kmh(Number.NaN)).toBe(0);
    expect(kmh(Number.POSITIVE_INFINITY)).toBe(360);
  });
});
