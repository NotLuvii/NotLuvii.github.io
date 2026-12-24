import { describe, expect, it } from "vitest";
import { createSlip, SLIP } from "../src/lap/look/slip";

const FRAME = 1 / 60;

describe("the slipstream behind the pointer", () => {
  it("costs nothing until the pointer moves, and again once its wake has gone", () => {
    const slip = createSlip();
    slip.step([0.5, 0.5], 1.6, FRAME);
    expect(slip.alive).toBe(false);
    slip.step([0.6, 0.5], 1.6, FRAME);
    expect(slip.alive).toBe(true);
    let s = 0;
    for (; slip.alive && s < 10; s += FRAME) slip.step([0.6, 0.5], 1.6, FRAME);
    expect(s).toBeGreaterThan(0.5);
    expect(s).toBeLessThan(3);
  });
  it("pulls the picture the way the pointer goes, as fast at any frame rate, and never too far", () => {
    const at = (fps: number) => {
      const slip = createSlip();
      slip.step([0.2, 0.5], 1.6, 1 / fps);
      for (let i = 1; i <= fps / 10; i++) slip.step([0.2 + (0.05 * i) / (fps / 10), 0.5], 1.6, 1 / fps);
      return slip.pull;
    };
    expect(at(60)[0]).toBeGreaterThan(0);
    expect(at(60)[1]).toBe(0);
    expect(at(120)[0]).toBeCloseTo(at(60)[0], 3);
    const flick = createSlip();
    flick.step([0, 0], 1.6, FRAME);
    flick.step([0.3, 0.3], 1.6, FRAME);
    expect(Math.hypot(...flick.pull)).toBeLessThanOrEqual(SLIP.most + 1e-9);
  });
  it("starts afresh where the pointer comes back in, with no line drawn across the picture", () => {
    const slip = createSlip();
    slip.step([0.1, 0.1], 1.6, FRAME);
    slip.step(null, 1.6, FRAME);
    slip.step([0.9, 0.9], 1.6, FRAME);
    expect(slip.pull).toEqual([0, 0]);
    expect(slip.from).toEqual([0.9, 0.9]);
  });
});
