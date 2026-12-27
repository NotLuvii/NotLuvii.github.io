import { describe, expect, it } from "vitest";
import { BLOOM, bloomSizes } from "../src/lap/look/bloom";

describe("bloom", () => {
  it("uses 4 levels on the light tiers and 6 elsewhere", () => {
    expect(BLOOM.levels).toEqual({ min: 4, low: 4, lean: 6, med: 6, high: 6 });
  });

  it("halves each level from half size, rounding up, and never goes below a pixel", () => {
    expect(bloomSizes(1440, 900, 6)).toEqual([[720, 450], [360, 225], [180, 113], [90, 57], [45, 29], [23, 15]]);
    expect(bloomSizes(3, 2, 4)).toEqual([[2, 1], [1, 1], [1, 1], [1, 1]]);
  });

  it("leaves everything up to white alone", () => {
    expect(BLOOM.threshold).toBeGreaterThanOrEqual(1);
  });
});
