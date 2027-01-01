import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { chapterStart, globalT } from "../src/lap/chapters";
import { fills, kmh, MOVES } from "../src/lap/hud";

describe("the strip's bars", () => {
  it("fill one after another as the lap is driven", () => {
    expect(fills(0)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(fills(1)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(fills(globalT(2, 0.5))).toEqual([1, 1, 0.5, 0, 0, 0, 0]);
    expect(fills(chapterStart(3))).toEqual([1, 1, 1, 0, 0, 0, 0]);
  });

  it("never empty again going forward", () => {
    let last = 0;
    for (let t = 0; t <= 1; t += 0.001) {
      const sum = fills(t).reduce((a, b) => a + b, 0);
      expect(sum).toBeGreaterThanOrEqual(last - 1e-9);
      last = sum;
    }
  });
});

describe("the speed readout", () => {
  it("is 0 at rest, the same either way, and tops out at 360", () => {
    expect(kmh(0)).toBe(0);
    expect(kmh(-0.05)).toBe(kmh(0.05));
    expect(kmh(1e6)).toBe(360);
    expect(kmh(-1e6)).toBe(360);
  });

  it("shows only while there is a speed: not for the car's drift at rest, but for any real scroll", () => {
    expect(MOVES).toBeGreaterThan(6);
    expect(kmh(1 / lap.stops.length / 30)).toBeGreaterThan(MOVES);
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
