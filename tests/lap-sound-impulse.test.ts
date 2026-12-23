import { describe, expect, it } from "vitest";
import { impulse } from "../src/lap/sound/impulse";

const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

describe("the room's impulse, generated", () => {
  it("decays", () => {
    const [l] = impulse(48000, 2.4, 1);
    const tenth = Math.floor(l.length / 10);
    expect(rms(l.subarray(l.length - tenth))).toBeLessThan(rms(l.subarray(0, tenth)) / 100);
  });

  it("is the same each time, and different left to right", () => {
    const [l1, r1] = impulse(48000, 1.2, 7);
    const [l2, r2] = impulse(48000, 1.2, 7);
    expect(l1).toEqual(l2);
    expect(r1).toEqual(r2);
    expect(l1).not.toEqual(r1);
  });

  it("has unit energy in each ear at every length, so the room is as loud on the low tier as on the high", () => {
    for (const seconds of [1.2, 2.4])
      for (const ch of impulse(48000, seconds, 3)) expect(Math.sqrt(ch.reduce((a, v) => a + v * v, 0))).toBeCloseTo(1, 6);
  });

  it("is seconds × rate long", () => {
    expect(impulse(48000, 2.4, 1)[0].length).toBe(115200);
  });
});
