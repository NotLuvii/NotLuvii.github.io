import { Color } from "three";
import { describe, expect, it } from "vitest";
import { BLOOM, bloomSizes } from "../src/lap/look/bloom";
import { LINE_HDR, SIGNAL } from "../src/lap/world/line";
import { LAMP_HDR } from "../src/lap/world/props";

describe("bloom", () => {
  it("uses 4 levels on the low tier and 6 elsewhere", () => {
    expect(BLOOM.levels).toEqual({ low: 4, med: 6, high: 6 });
  });

  it("halves each level from half size, rounding up, and never goes below a pixel", () => {
    expect(bloomSizes(1440, 900, 6)).toEqual([[720, 450], [360, 225], [180, 113], [90, 57], [45, 29], [23, 15]]);
    expect(bloomSizes(3, 2, 4)).toEqual([[2, 1], [1, 1], [1, 1], [1, 1]]);
  });

  it("catches the racing line and the start lights, and leaves the rest of the night alone", () => {
    const line = new Color(SIGNAL); // linear, as the shader gets it
    expect(Math.max(line.r, line.g, line.b) * LINE_HDR).toBeGreaterThan(BLOOM.threshold + BLOOM.knee);
    expect(LAMP_HDR).toBeGreaterThan(BLOOM.threshold + BLOOM.knee);
    expect(BLOOM.threshold).toBeGreaterThanOrEqual(1);
  });
});
