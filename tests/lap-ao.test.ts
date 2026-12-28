import { describe, expect, it } from "vitest";
import { AO, hidden } from "../src/lap/look/ao";

describe("ambient occlusion", () => {
  it("counts what stands before a surface, not the surface itself nor what is behind it", () => {
    const up = [0, 0, 1] as const;
    expect(hidden([0.1, 0, 0], up)).toBe(0);
    expect(hidden([0.1, 0, -0.1], up)).toBe(0);
    expect(hidden([0.1, 0, 0.1], up)).toBeGreaterThan(0.5);
  });

  it("weighs the near more than the far, and nothing past its reach", () => {
    const up = [0, 0, 1] as const;
    expect(hidden([0.05, 0, 0.05], up)).toBeGreaterThan(hidden([0.2, 0, 0.2], up));
    expect(hidden([AO.reach, 0, AO.reach], up)).toBe(0);
  });
});
