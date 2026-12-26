import { describe, expect, it } from "vitest";
import { createLiquid, grid, LIQUID } from "../src/lap/look/liquid";

const FRAME = 1 / 60;

describe("the liquid behind the pointer", () => {
  it("costs nothing until the pointer moves, and again once it has run dry", () => {
    const liquid = createLiquid();
    liquid.step([0.5, 0.5], 1.6, FRAME);
    expect(liquid.alive).toBe(false);
    liquid.step([0.6, 0.5], 1.6, FRAME);
    expect(liquid.alive).toBe(true);
    let s = 0;
    for (; liquid.alive && s < 10; s += FRAME) liquid.step([0.6, 0.5], 1.6, FRAME);
    expect(s).toBeGreaterThan(1);
    expect(s).toBeLessThan(4);
    // By then nothing of it is left to see: it doesn't vanish, it has thinned out below its own edge.
    expect(Math.exp(-LIQUID.dries * s)).toBeLessThan(LIQUID.edge[0]);
  });
  it("is pushed the way the pointer goes, as fast at any frame rate, and never too far", () => {
    const at = (fps: number) => {
      const liquid = createLiquid();
      liquid.step([0.2, 0.5], 1.6, 1 / fps);
      for (let i = 1; i <= fps / 10; i++) liquid.step([0.2 + (0.05 * i) / (fps / 10), 0.5], 1.6, 1 / fps);
      return liquid.push;
    };
    // In heights of the picture a second, either way: 0.5 of its width is 0.8 of its height.
    expect(at(60)[0]).toBeCloseTo(0.8, 3);
    expect(at(60)[1]).toBe(0);
    expect(at(120)[0]).toBeCloseTo(at(60)[0], 3);
    const flick = createLiquid();
    flick.step([0, 0], 1.6, FRAME);
    flick.step([0.3, 0.3], 1.6, FRAME);
    expect(Math.hypot(...flick.push)).toBeLessThanOrEqual(LIQUID.most + 1e-9);
  });
  it("starts afresh where the pointer comes back in, with no line drawn across the picture", () => {
    const liquid = createLiquid();
    liquid.step([0.1, 0.1], 1.6, FRAME);
    liquid.step(null, 1.6, FRAME);
    liquid.step([0.9, 0.9], 1.6, FRAME);
    expect(liquid.push).toEqual([0, 0]);
    expect(liquid.from).toEqual([0.9, 0.9]);
  });
  it("splashes once at a click, where the pointer is", () => {
    const liquid = createLiquid();
    liquid.splash();
    liquid.step([0.4, 0.4], 1.6, FRAME);
    expect(liquid.alive).toBe(true);
    expect(liquid.splashed).toBe(1);
    liquid.step([0.4, 0.4], 1.6, FRAME);
    expect(liquid.splashed).toBe(0);
    // Not where there is no pointer.
    const away = createLiquid();
    away.splash();
    away.step(null, 1.6, FRAME);
    away.step([0.4, 0.4], 1.6, FRAME);
    expect(away.splashed).toBe(0);
  });
  it("runs on square cells, as many down any screen, and never too many across", () => {
    for (const [w, h] of [[1440, 900], [2560, 1440], [1024, 768]]) {
      const [gw, gh] = grid(w, h, 90);
      expect(gh).toBe(90);
      expect(gw / gh).toBeCloseTo(w / h, 1);
    }
    expect(grid(5120, 1440, 90)[0]).toBeLessThanOrEqual(90 * 2.6);
  });
});
