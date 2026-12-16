import { describe, expect, it } from "vitest";
import { parseFlags } from "../src/lap/flags";
import { TIERS, chooseTier } from "../src/lap/tier";

const none = parseFlags("");

describe("URL flags", () => {
  it("reads every flag", () => {
    expect(parseFlags("?q=low&clean&s=12&chapter=paddock&force3d")).toEqual({ q: "low", clean: true, perf: false, s: 12, chapter: "paddock", force3d: true });
    expect(parseFlags("?perf").perf).toBe(true);
  });

  it("ignores values it doesn't know", () => {
    const f = parseFlags("?q=ultra&chapter=nope&s=x");
    expect(f).not.toHaveProperty("q");
    expect(f).not.toHaveProperty("chapter");
    expect(f).not.toHaveProperty("s");
  });

  it("has every switch off with no flags", () => {
    expect(none).toEqual({ clean: false, perf: false, force3d: false });
  });
});

describe("quality tiers", () => {
  it("gives phones the low tier", () => {
    expect(chooseTier(none, { coarse: true, minDim: 412 })).toBe("low");
  });

  it("gives desktops the medium tier", () => {
    expect(chooseTier(none, { coarse: false, minDim: 900 })).toBe("med");
  });

  it("lets ?q choose, whatever the device", () => {
    expect(chooseTier({ ...none, q: "high" }, { coarse: true, minDim: 412 })).toBe("high");
    expect(chooseTier({ ...none, q: "low" }, { coarse: false, minDim: 1200 })).toBe("low");
  });

  it("caps the pixel ratio per tier as the spec sets", () => {
    expect(TIERS).toEqual({
      low: { maxDpr: 1, renderScale: 0.75, msaa: false },
      med: { maxDpr: 1.5, renderScale: 1, msaa: true },
      high: { maxDpr: 2, renderScale: 1, msaa: true },
    });
  });
});
