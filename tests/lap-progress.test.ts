import { describe, expect, it } from "vitest";
import { damp, Progress, Spring2 } from "../src/lap/progress";

describe("damping", () => {
  it("doesn't move in no time, and arrives given long enough", () => {
    expect(damp(0, 1, 2.6, 0)).toBe(0);
    expect(damp(0, 1, 2.6, 1e3)).toBeCloseTo(1, 9);
  });

  it("is the same in two half steps as in one whole step, so it doesn't depend on the frame rate", () => {
    const dt = 1 / 37;
    expect(Math.abs(damp(damp(0.2, 0.9, 2.6, dt / 2), 0.9, 2.6, dt / 2) - damp(0.2, 0.9, 2.6, dt))).toBeLessThan(1e-9);
  });
});

describe("scroll progress", () => {
  for (const fps of [60, 30]) {
    it(`settles on its target within 2.5 s at ${fps} fps`, () => {
      const p = new Progress();
      p.target = 1;
      for (let i = 0; i < 2.5 * fps; i++) p.step(1 / fps);
      expect(p.value).toBeGreaterThan(0.99);
    });
  }

  it("keeps a finite velocity through a jump, and through a frame of no time", () => {
    const p = new Progress();
    p.step(1 / 60);
    p.target = 1;
    p.step(1 / 60);
    expect(Number.isFinite(p.velocity)).toBe(true);
    expect(p.velocity).toBeGreaterThan(0);
    p.step(0);
    expect(Number.isFinite(p.velocity)).toBe(true);
  });

  it("caps a long frame at 0.1 s, so a stalled tab doesn't leap", () => {
    const a = new Progress();
    const b = new Progress();
    a.target = b.target = 1;
    a.step(5);
    b.step(0.1);
    expect(a.value).toBe(b.value);
  });

  it("lands exactly on its target, so the lap's ends are 0 and 1", () => {
    const p = new Progress();
    p.target = 1;
    for (let i = 0; i < 600; i++) p.step(1 / 60);
    expect(p.value).toBe(1);
  });

  it("snaps to its target with no velocity", () => {
    const p = new Progress();
    p.target = 0.4;
    p.snap();
    expect(p.value).toBe(0.4);
    expect(p.velocity).toBe(0);
  });
});

describe("pointer parallax spring", () => {
  it("is critically damped: it never overshoots, and arrives within 2 s", () => {
    const s = new Spring2();
    let max = 0;
    for (let i = 0; i < 120; i++) {
      s.step(1, 0, 1 / 60);
      max = Math.max(max, s.x);
    }
    expect(max).toBeLessThanOrEqual(1);
    expect(s.x).toBeGreaterThan(0.99);
    expect(s.y).toBe(0);
  });

  it("moves the same at 30 fps as at 120 fps", () => {
    const a = new Spring2();
    const b = new Spring2();
    for (let i = 0; i < 15; i++) a.step(1, -1, 1 / 30);
    for (let i = 0; i < 60; i++) b.step(1, -1, 1 / 120);
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.y).toBeCloseTo(b.y, 6);
  });
});
