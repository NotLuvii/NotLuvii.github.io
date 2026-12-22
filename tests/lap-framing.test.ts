import { describe, expect, it } from "vitest";
import { ASIDE, frameFov, frameShift, UP } from "../src/lap/framing";

const width = (fov: number, aspect: number) => Math.tan((fov * Math.PI) / 360) * aspect;

describe("how a shot sits on a screen", () => {
  it("is as composed on wide screens, and never wider than 100° on tall ones", () => {
    expect(frameFov(34, 1.6)).toBe(34);
    expect(frameFov(34, 21 / 9)).toBe(34);
    for (const fov of [28, 40, 58]) expect(frameFov(fov, 0.4)).toBeLessThanOrEqual(100);
  });

  it("keeps at least three fifths of the shot's width on a phone", () => {
    for (const aspect of [390 / 844, 412 / 915, 0.75]) expect(width(frameFov(34, aspect), aspect) / width(34, 1.6)).toBeGreaterThan(0.6);
  });

  it("moves the picture away from the words: aside on a wide screen, up on a tall one", () => {
    expect(frameShift(1, 1.6)).toEqual([ASIDE, 0]);
    expect(frameShift(-1, 1.6)).toEqual([-ASIDE, 0]);
    expect(frameShift(0, 1.6)[0]).toBeCloseTo(0);
    expect(frameShift(1, 0.46)).toEqual([0, UP]);
  });
});
