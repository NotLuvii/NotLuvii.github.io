import { describe, expect, it } from "vitest";
import { cocAt, DOF } from "../src/lap/look/dof";

describe("the depth of field's circle of confusion", () => {
  it("is nothing at the focus, grows behind it up to the far limit, and in front of it down to −1", () => {
    expect(cocAt(40, 40)).toBe(0);
    expect(cocAt(80, 40)).toBeCloseTo(0.5 * DOF.far, 9);
    expect(cocAt(1e9, 40)).toBeCloseTo(DOF.far, 6);
    expect(cocAt(20, 40)).toBeCloseTo(-DOF.near, 9);
    expect(cocAt(0.5, 40)).toBe(-1);
  });
});
