import { describe, expect, it } from "vitest";
import { CCTV } from "../src/lap/set/build";

describe("the vehicle counter's camera", () => {
  it("has its arm against the pole it hangs on, and the pole goes past it", () => {
    const [dx, dz] = [CCTV.at[0] - CCTV.foot[0], CCTV.at[2] - CCTV.foot[2]];
    // As far behind it as its plate is, and the pole's own half.
    expect(Math.hypot(dx, dz)).toBeCloseTo(0.3035 * CCTV.scale + CCTV.pole, 3);
    // Straight behind where it looks.
    expect(Math.atan2(dx, dz)).toBeCloseTo(CCTV.turn, 5);
  });
});
