import { describe, expect, it } from "vitest";
import { GRAIN, VIGNETTE, vignetteAt } from "../src/lap/look/composite";
import { ALL_FX, fxFor } from "../src/lap/look/fx";

describe("the passes each tier runs", () => {
  it("runs every pass on med and high, in the spec's order", () => {
    expect(fxFor("med")).toEqual(["tone", "bloom", "grain", "vignette", "ao", "dof", "ca", "warp", "liquid", "haze", "smoke", "streaks", "dirt"]);
    expect(fxFor("high")).toEqual(fxFor("med"));
    expect(ALL_FX).toEqual(fxFor("med"));
  });

  it("leaves ambient occlusion, depth of field, the slipstream, streaks and dirt off the low tier", () => {
    expect(fxFor("low")).toEqual(["tone", "bloom", "grain", "vignette", "ca", "warp", "haze", "smoke"]);
  });

  it("narrows to the ?fx list, keeping pass order, and never adds what the tier leaves out", () => {
    expect(fxFor("med", ["bloom", "tone"])).toEqual(["tone", "bloom"]);
    expect(fxFor("low", ["dof", "tone"])).toEqual(["tone"]);
    expect(fxFor("med", "none")).toEqual([]);
  });
});

describe("grain and vignette", () => {
  it("keeps the grain fine: at most 0.04 in display space, and less in the highlights", () => {
    expect(GRAIN.shadows).toBeGreaterThan(0);
    expect(GRAIN.shadows).toBeLessThanOrEqual(0.04);
    expect(GRAIN.highlights).toBeLessThan(GRAIN.shadows);
  });

  it("darkens the corners by 35% at most, and leaves the middle alone", () => {
    expect(VIGNETTE.strength).toBe(0.35);
    expect(vignetteAt(0.5, 0.5)).toBe(1);
    expect(vignetteAt(0.5, 0.8)).toBe(1); // well inside the frame
    expect(vignetteAt(0, 0)).toBeCloseTo(0.65, 5);
    expect(vignetteAt(1, 1)).toBeCloseTo(0.65, 5);
    expect(vignetteAt(0, 0.5)).toBeGreaterThan(0.85); // the middle of an edge, lightly
  });
});
