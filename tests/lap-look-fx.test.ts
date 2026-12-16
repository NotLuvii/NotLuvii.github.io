import { describe, expect, it } from "vitest";
import { ALL_FX, fxFor } from "../src/lap/look/fx";

describe("the passes each tier runs", () => {
  it("runs every pass on med and high, in the spec's order", () => {
    expect(fxFor("med")).toEqual(["tone", "bloom", "grain", "vignette", "dof", "ca", "warp", "streaks", "dirt"]);
    expect(fxFor("high")).toEqual(fxFor("med"));
    expect(ALL_FX).toEqual(fxFor("med"));
  });

  it("leaves depth of field, streaks and dirt off the low tier", () => {
    expect(fxFor("low")).toEqual(["tone", "bloom", "grain", "vignette", "ca", "warp"]);
  });

  it("narrows to the ?fx list, keeping pass order, and never adds what the tier leaves out", () => {
    expect(fxFor("med", ["bloom", "tone"])).toEqual(["tone", "bloom"]);
    expect(fxFor("low", ["dof", "tone"])).toEqual(["tone"]);
    expect(fxFor("med", "none")).toEqual([]);
  });
});
