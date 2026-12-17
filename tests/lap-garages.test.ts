import { describe, expect, it } from "vitest";
import { more } from "../src/content";
import { garageAt, garageSlot, HOLD } from "../src/lap/garages";

const n = more.length;

describe("the garages", () => {
  it("names the garage the camera holds at, and none before or after", () => {
    for (let i = 0; i < n; i++) expect(garageAt(garageSlot(i, n) + HOLD / 2, n)).toBe(i);
    expect(garageAt(0.1, n)).toBe(-1);
    expect(garageAt(0.97, n)).toBe(-1);
  });

  it("hands over halfway between two garages", () => {
    const mid = (garageSlot(2, n) + HOLD + garageSlot(3, n)) / 2;
    expect(garageAt(mid - 1e-4, n)).toBe(2);
    expect(garageAt(mid + 1e-4, n)).toBe(3);
  });

  it("holds each garage through its stop, and spreads the garages over the chapter as before", () => {
    expect(garageSlot(0, n)).toBe(0.3);
    expect(garageSlot(n - 1, n) + HOLD).toBeLessThan(0.95);
    for (let i = 0; i < n; i++) {
      expect(garageAt(garageSlot(i, n), n)).toBe(i);
      expect(garageAt(garageSlot(i, n) + HOLD, n)).toBe(i);
    }
  });
});
