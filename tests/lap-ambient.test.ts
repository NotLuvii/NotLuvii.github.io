import { describe, expect, it } from "vitest";
import { AMBIENT_FPS, breath, frameCost, frameGate } from "../src/lap/ambient";
import { parseFlags } from "../src/lap/flags";

/** How many of `seconds` of 120 Hz frames the gate lets through, asking for `want` every time. */
function granted(tier: "low" | "med" | "high", want: "motion" | "ambient", seconds = 2) {
  const gate = frameGate(tier);
  let n = 0;
  for (let i = 0; i < 120 * seconds; i++) if (gate(1000 + (i * 1000) / 120, want)) n++;
  return n / seconds;
}

describe("the frame gate", () => {
  it("lets every moving frame through on med and high", () => {
    expect(granted("med", "motion")).toBe(120);
    expect(granted("high", "motion")).toBe(120);
  });

  it("caps every frame at 30 a second on low", () => {
    expect(granted("low", "motion")).toBeLessThanOrEqual(AMBIENT_FPS);
    expect(granted("low", "motion")).toBeGreaterThanOrEqual(AMBIENT_FPS - 1);
  });

  it("draws at most 30 frames a second at rest, on every tier", () => {
    for (const tier of ["low", "med", "high"] as const) {
      expect(granted(tier, "ambient"), tier).toBeLessThanOrEqual(AMBIENT_FPS);
      expect(granted(tier, "ambient"), tier).toBeGreaterThanOrEqual(AMBIENT_FPS - 1);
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
  it("at rest, spends at most a quarter of the time drawing: 80 ms frames come at most every 320 ms", () => {
    const gate = frameGate("med");
    const times: number[] = [];
    for (let i = 0; i < 2000; i++) {
      const now = 1000 + i * (1000 / 60);
      if (gate(now, "ambient")) {
        times.push(now);
        gate.cost(80);
      }
    }
    for (let i = 2; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(310);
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
    expect(n).toBeGreaterThanOrEqual(AMBIENT_FPS * 3 - 1);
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
});
