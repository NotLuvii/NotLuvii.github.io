import { describe, expect, it } from "vitest";
import { DRIFT, hang, LEAN, NOSE, tilt } from "../src/lap/set/hover";

describe("the car hanging in the air", () => {
  const all = Array.from({ length: 6000 }, (_, i) => hang(i / 30, 1));

  it("drifts slowly, up and down and over, and stays about its place", () => {
    const rises = all.map((h) => h.rise);
    expect(Math.max(...rises)).toBeGreaterThan(DRIFT.rise * 0.6);
    expect(Math.min(...rises)).toBeLessThan(-DRIFT.rise * 0.6);
    for (const [i, h] of all.entries()) {
      expect(Math.abs(h.rise)).toBeLessThanOrEqual(DRIFT.rise);
      expect(Math.abs(h.tip[0])).toBeLessThanOrEqual(DRIFT.nose);
      expect(Math.abs(h.tip[2])).toBeLessThanOrEqual(DRIFT.roll);
      // Less than eight centimetres a second.
      if (i) expect(Math.abs(h.rise - all[i - 1].rise) * 30).toBeLessThan(0.08);
    }
  });

  it("levels out from its fall, so that it hangs flat", () => {
    expect(hang(3, 1).level).toBe(1);
    expect(tilt(1, hang(3, 0))).toEqual([NOSE, LEAN]);
    const [nose, lean] = tilt(1, { level: 1, rise: 0, tip: [0, 0, 0] });
    expect([nose, lean]).toEqual([0, 0]);
  });

  it("is still on the ground, and grows as it leaves it", () => {
    expect(hang(3, 0)).toEqual({ level: 0, rise: 0, tip: [0, 0, 0] });
    expect(hang(1, 0.5).rise).toBeCloseTo(hang(1, 1).rise / 2, 9);
  });
});
