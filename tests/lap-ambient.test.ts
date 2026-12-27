import { describe, expect, it } from "vitest";
import { breath, frameCost, frameGate, LIGHT_FPS, restFps, restReady } from "../src/lap/ambient";
import { parseFlags } from "../src/lap/flags";

/** How many of `seconds` of 120 Hz frames the gate lets through, asking for `want` every time. */
function granted(tier: "low" | "med" | "high", want: "motion" | "ambient" | "away", seconds = 2, hz = 120) {
  const gate = frameGate(tier);
  let n = 0;
  for (let i = 0; i < hz * seconds; i++) if (gate(1000 + (i * 1000) / hz, want)) n++;
  return n / seconds;
}

describe("the frame gate", () => {
  it("lets every moving frame through on med and high, up to 100 Hz", () => {
    for (const hz of [60, 75, 90, 100]) for (const tier of ["med", "high"] as const) expect(granted(tier, "motion", 2, hz), `${tier} at ${hz} Hz`).toBe(hz);
  });

  it("on a faster screen draws every second or third refresh, evenly, and never under 60 a second", () => {
    for (const [hz, each] of [[120, 2], [144, 2], [165, 2], [240, 3]]) {
      expect(granted("med", "motion", 2, hz), `${hz} Hz`).toBeCloseTo(hz / each, 0);
      expect(hz / each).toBeGreaterThanOrEqual(60);
    }
  });

  it("behind another window, draws only now and then", () => {
    for (const tier of ["low", "med", "high"] as const) expect(granted(tier, "away"), tier).toBeLessThanOrEqual(12);
    expect(granted("med", "away")).toBeGreaterThanOrEqual(8);
  });

  it("caps every frame at 30 a second on low", () => {
    expect(granted("low", "motion")).toBeLessThanOrEqual(LIGHT_FPS);
    expect(granted("low", "motion")).toBeGreaterThanOrEqual(LIGHT_FPS - 1);
  });

  it("at rest, draws 60 frames a second, so that what flows does so smoothly, and 30 on low", () => {
    expect([restFps("high"), restFps("med"), restFps("low")]).toEqual([60, 60, 30]);
    for (const tier of ["low", "med", "high"] as const) {
      expect(granted(tier, "ambient"), tier).toBeLessThanOrEqual(restFps(tier));
      expect(granted(tier, "ambient"), tier).toBeGreaterThanOrEqual(restFps(tier) - 1);
    }
  });

  it("at 30 Hz screens, draws every frame at rest", () => {
    const gate = frameGate("med");
    let n = 0;
    for (let i = 0; i < 60; i++) if (gate(1000 + (i * 1000) / 30, "ambient")) n++;
    expect(n).toBe(60);
  });
});

describe("the frame gate on a slow device", () => {
  it("keeps 30 frames a second at rest on a device that holds 30 while moving (each frame two 60 Hz refreshes)", () => {
    const gate = frameGate("low");
    const refresh = 1000 / 60;
    let n = 0;
    for (let i = 0; i < 600; i++) {
      const now = 1000 + i * refresh;
      if (gate(now, "ambient")) {
        // The GPU's share shows as the next frame arriving one refresh late.
        gate.cost(frameCost(4, 2 * refresh, refresh));
        if (i >= 300) n++;
      }
    }
    expect(n / 5).toBeGreaterThanOrEqual(LIGHT_FPS - 1);
  });

  it("starts the life at rest once the loading settles, or 8 seconds after the first frame if it hasn't", () => {
    expect(restReady(true, 0)).toBe(true);
    expect(restReady(false, 2_000)).toBe(false);
    expect(restReady(false, 7_999)).toBe(false);
    expect(restReady(false, 8_000)).toBe(true);
  });

  it("at rest, spends at most half the time drawing: 80 ms frames come at most every 160 ms", () => {
    const gate = frameGate("med");
    const times: number[] = [];
    for (let i = 0; i < 2000; i++) {
      const now = 1000 + i * (1000 / 60);
      if (gate(now, "ambient")) {
        times.push(now);
        gate.cost(80);
      }
    }
    for (let i = 2; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(150);
  });

  it("never holds back a moving frame for its cost", () => {
    const gate = frameGate("med");
    gate.cost(80);
    expect(gate(1000, "motion")).toBe(true);
    expect(gate(1016, "motion")).toBe(true);
  });

  it("after one long stall (a texture upload, a busy tab), still draws at rest within a second", () => {
    const gate = frameGate("med");
    expect(gate(1000, "ambient")).toBe(true);
    gate.cost(3000);
    let next = -1;
    for (let i = 1; i < 600 && next < 0; i++) {
      const now = 1000 + i * (1000 / 60);
      if (gate(now, "ambient")) next = now;
    }
    expect(next).toBeGreaterThan(0);
    expect(next - 1000).toBeLessThanOrEqual(1000 + 1000 / 60);
  });

  it("recovers the 30 frames a second once frames are cheap again", () => {
    const gate = frameGate("med");
    gate.cost(80);
    let n = 0;
    for (let i = 0; i < 600; i++) {
      const now = 1000 + i * (1000 / 60);
      if (gate(now, "ambient")) {
        gate.cost(2);
        if (i >= 420) n++;
      }
    }
    expect(n).toBeGreaterThanOrEqual(LIGHT_FPS * 3 - 1);
  });
});

describe("a frame's cost", () => {
  it("is its CPU time when the next frame comes on time", () => {
    expect(frameCost(2, 1000 / 60, 1000 / 60)).toBe(2);
  });

  it("counts the GPU's share: the next frame 200 ms late at 60 Hz means about 183 ms", () => {
    expect(frameCost(2, 200, 1000 / 60)).toBeCloseTo(200 - 1000 / 60, 6);
  });

  it("is never negative", () => {
    expect(frameCost(0, 5, 1000 / 60)).toBe(0);
  });
});

describe("the camera's breathing", () => {
  const samples = Array.from({ length: 20 * 60 }, (_, i) => breath(i / 60));

  it("stays within ±0.12 of the sway on each axis", () => {
    for (const b of samples) {
      expect(Math.abs(b.x)).toBeLessThanOrEqual(0.12);
      expect(Math.abs(b.y)).toBeLessThanOrEqual(0.12);
    }
  });

  it("moves smoothly: under 0.004 from one 60 Hz frame to the next", () => {
    for (let i = 1; i < samples.length; i++) {
      expect(Math.abs(samples[i].x - samples[i - 1].x)).toBeLessThan(0.004);
      expect(Math.abs(samples[i].y - samples[i - 1].y)).toBeLessThan(0.004);
    }
  });

  it("is never still: spans at least 0.05 on each axis over 20 s", () => {
    const span = (k: "x" | "y") => Math.max(...samples.map((b) => b[k])) - Math.min(...samples.map((b) => b[k]));
    expect(span("x")).toBeGreaterThanOrEqual(0.05);
    expect(span("y")).toBeGreaterThanOrEqual(0.05);
  });
});

describe("?still", () => {
  it("parses", () => {
    expect(parseFlags("?still").still).toBe(true);
    expect(parseFlags("").still).toBe(false);
  });

  it("starts the clock at ?time=<seconds> (held there with ?still), for stills of a later moment", () => {
    expect(parseFlags("?still&time=12.5").time).toBe(12.5);
    expect(parseFlags("?still").time).toBeUndefined();
    for (const bad of ["-1", "x", "", "Infinity"]) expect(parseFlags(`?still&time=${bad}`).time, bad).toBeUndefined();
  });
});
