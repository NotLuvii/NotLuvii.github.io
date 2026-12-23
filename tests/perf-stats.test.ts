import { describe, expect, it } from "vitest";
import { summarize } from "../tools/perf-stats.mjs";

describe("the frame statistics the performance tool reports", () => {
  it("summarizes steady frames", () => {
    const s = summarize([16, 17, 16, 17]);
    expect(s.frames).toBe(4);
    expect(s.fps).toBeCloseTo(60.6, 1);
    expect(s.p50).toBe(16);
    expect(s.p95).toBe(17);
  });

  it("a hitch shows in p95, not p50", () => {
    const one = summarize([...Array(19).fill(16), 200]);
    expect(one.frames).toBe(20);
    expect(one.p50).toBe(16);
    expect(one.p95).toBe(16);
    expect(summarize([...Array(18).fill(16), 200, 200]).p95).toBe(200);
  });

  it("nothing drawn gives zeros", () => {
    expect(summarize([])).toEqual({ frames: 0, fps: 0, p50: 0, p95: 0 });
  });
});
