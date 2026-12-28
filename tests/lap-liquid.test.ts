import { describe, expect, it } from "vitest";
import { createLiquid, grid, LIQUID } from "../src/lap/look/liquid";

const FRAME = 1 / 60;

describe("the water behind the pointer", () => {
  it("costs nothing until the pointer moves, and again once it has come to rest", () => {
    const liquid = createLiquid();
    liquid.step([0.5, 0.5], 1.6, FRAME);
    liquid.draw();
    expect(liquid.alive).toBe(false);
    liquid.step([0.6, 0.5], 1.6, FRAME);
    liquid.draw();
    expect(liquid.alive).toBe(true);
    expect(liquid.seen).toBe(1);
    let s = 0;
    let seen = 1;
    for (; liquid.alive && s < 10; s += FRAME) {
      liquid.step([0.6, 0.5], 1.6, FRAME);
      liquid.draw();
      // It is let go level, not cut off.
      expect(seen - liquid.seen).toBeLessThan(0.05);
      expect(liquid.seen).toBeLessThanOrEqual(seen);
      seen = liquid.seen;
    }
    expect(seen).toBeLessThan(0.03);
    expect(s).toBeGreaterThan(1);
    expect(s).toBeLessThan(4);
  });
  it("goes on as fast at any frame rate, and draws no more than a few steps in a slow frame", () => {
    for (const fps of [30, 60, 100, 144, 240]) {
      const liquid = createLiquid();
      let steps = 0;
      for (let i = 0; i < fps * 2; i++) {
        liquid.step([0.5, 0.5], 1.6, 1 / fps);
        liquid.draw();
        steps += liquid.steps;
        expect(liquid.steps).toBeLessThanOrEqual(LIQUID.most);
      }
      expect(Math.abs(steps - 2 / LIQUID.step)).toBeLessThanOrEqual(1);
    }
    const slow = createLiquid();
    slow.step([0.5, 0.5], 1.6, 0.4);
    slow.draw();
    expect(slow.steps).toBe(LIQUID.most);
    slow.step([0.5, 0.5], 1.6, FRAME);
    slow.draw();
    expect(slow.steps).toBe(2);
  });
  it("is pressed all along the way the pointer went, with no gap where a frame was too short for a step", () => {
    const liquid = createLiquid();
    liquid.step([0.2, 0.5], 1.6, 1 / 240);
    liquid.draw();
    let end: readonly number[] = [0.2, 0.5];
    for (let i = 1; i <= 48; i++) {
      liquid.step([0.2 + i / 100, 0.5], 1.6, 1 / 240);
      liquid.draw();
      if (!liquid.steps) continue;
      expect(liquid.from).toEqual(end);
      end = [...liquid.to];
    }
    expect(end[0]).toBeCloseTo(0.68, 1);
  });
  it("leaves rings close together, however fast the pointer goes, and more of them the longer it does", () => {
    const beats = (speed: number) => {
      const liquid = createLiquid();
      liquid.step([0, 0.5], 1, FRAME);
      liquid.draw();
      let n = 0;
      for (let i = 1; i <= 30; i++) {
        liquid.step([speed * i * FRAME, 0.5], 1, FRAME);
        liquid.draw();
        n += liquid.beat[1] - liquid.beat[0];
      }
      return n;
    };
    expect(beats(0.1)).toBeCloseTo(LIQUID.beats / 2, 1);
    expect(beats(2)).toBeCloseTo(1 / LIQUID.every, 1);
  });
  it("loses nothing of a click, a stroke or the time in frames that are not drawn", () => {
    const liquid = createLiquid();
    liquid.step([0.2, 0.5], 1.6, 1 / 144);
    liquid.draw();
    liquid.splash();
    let steps = 0;
    let stones = 0;
    let end: readonly number[] = [0.2, 0.5];
    for (let i = 1; i <= 144; i++) {
      liquid.step([0.2 + i / 288, 0.5], 1.6, 1 / 144);
      if (i % 2) continue;
      liquid.draw();
      expect(liquid.from).toEqual(end);
      end = [...liquid.to];
      steps += liquid.steps;
      stones += liquid.splashed;
    }
    expect(stones).toBe(1);
    expect(end[0]).toBeCloseTo(0.7, 2);
    expect(Math.abs(steps - 1 / LIQUID.step)).toBeLessThanOrEqual(2);
  });
  it("is not let go before its rings have gone out, however few frames a busy computer draws", () => {
    for (const fps of [5, 12, 60]) {
      const liquid = createLiquid();
      liquid.splash();
      let steps = 0;
      for (let i = 0; i < fps * 40; i++) {
        liquid.step([0.5, 0.5], 1.6, 1 / fps);
        if (!liquid.alive) break;
        liquid.draw();
        steps += liquid.steps;
      }
      expect(steps * LIQUID.step, `${fps} fps`).toBeCloseTo(LIQUID.lasts, 0);
      expect(liquid.alive).toBe(false);
    }
  });
  it("comes to rest in a while the visitor can wait, on the slowest computer too, its rings well on their way", () => {
    for (const fps of [1.5, 2, 3, 5]) {
      const liquid = createLiquid();
      liquid.splash();
      let [steps, real] = [0, 0];
      while (real < 120) {
        real += 1 / fps;
        liquid.step([0.5, 0.5], 1.6, 1 / fps);
        if (!liquid.alive) break;
        liquid.draw();
        steps += liquid.steps;
      }
      expect(real, `${fps} fps`).toBeLessThan(LIQUID.longest + 2.5 / fps);
      // Out to a fifth of the picture's height, at the least.
      expect(steps * LIQUID.step * LIQUID.speed, `${fps} fps`).toBeGreaterThan(0.2);
    }
  });
  it("never runs away: a ring crosses less than a cell in a step", () => {
    // The wave equation on these nine cells holds while (speed · step · cells)² · 16/3 stays under 4.
    expect((LIQUID.speed * LIQUID.step * LIQUID.cells) ** 2 * (16 / 3)).toBeLessThan(3);
    // And a ring is some cells wide, or it would break up.
    expect((LIQUID.speed / LIQUID.beats) * LIQUID.cells).toBeGreaterThan(8);
  });
  it("starts afresh where the pointer comes back in, with no line drawn across the picture", () => {
    const liquid = createLiquid();
    liquid.step([0.1, 0.1], 1.6, FRAME);
    liquid.draw();
    liquid.step(null, 1.6, FRAME);
    liquid.draw();
    liquid.step([0.9, 0.9], 1.6, FRAME);
    liquid.draw();
    expect(liquid.from).toEqual([0.9, 0.9]);
    expect(liquid.alive).toBe(false);
  });
  it("splashes once at a click, where the pointer is", () => {
    const liquid = createLiquid();
    liquid.splash();
    liquid.step([0.4, 0.4], 1.6, FRAME);
    liquid.draw();
    expect(liquid.alive).toBe(true);
    expect(liquid.splashed).toBe(1);
    liquid.step([0.4, 0.4], 1.6, FRAME);
    liquid.draw();
    expect(liquid.splashed).toBe(0);
    // Not where there is no pointer.
    const away = createLiquid();
    away.splash();
    away.step(null, 1.6, FRAME);
    away.step([0.4, 0.4], 1.6, FRAME);
    away.draw();
    expect(away.steps).toBeGreaterThan(0);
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
