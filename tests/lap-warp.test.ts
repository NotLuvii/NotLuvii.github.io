import { describe, expect, it } from "vitest";
import { chapterStart } from "../src/lap/chapters";
import { kmh } from "../src/lap/hud";
import { CA, caScale } from "../src/lap/look/composite";
import { createWarp, isCut, linesBetween, WARP } from "../src/lap/look/warp";

describe("the sector-line warp", () => {
  it("counts the chapter lines between two points, either way", () => {
    expect(linesBetween(0.01, chapterStart(1) + 0.01)).toBe(1);
    expect(linesBetween(chapterStart(3) + 0.01, 0.01)).toBe(3);
    expect(linesBetween(0.2, 0.2)).toBe(0);
  });

  it("is at full strength at the speed readout's top speed", () => {
    expect(kmh(WARP.fullSpeed)).toBe(360);
    expect(kmh(WARP.fullSpeed * 0.9)).toBeLessThan(360);
  });

  it("doesn't fire on the first frame, a deep link or an instant jump", () => {
    const w = createWarp();
    expect(w.step(chapterStart(2) + 0.01, 0, 1 / 60, false)).toBe(0); // first frame
    expect(w.step(chapterStart(4) + 0.01, 0, 1 / 60, true)).toBe(0); // jumped
    expect(w.active).toBe(false);
  });

  it("fires when the lap crosses a line, scaled by speed, and fades to exactly 0", () => {
    const w = createWarp();
    w.step(chapterStart(1) - 0.002, WARP.fullSpeed / 2, 1 / 60, false);
    const s = w.step(chapterStart(1) + 0.002, WARP.fullSpeed / 2, 1 / 60, false);
    expect(s).toBeCloseTo(0.5, 1);
    expect(w.active).toBe(true);
    let last = s;
    for (let i = 0; i < 60; i++) {
      const next = w.step(chapterStart(1) + 0.002, 0, 1 / 60, false);
      expect(next).toBeLessThanOrEqual(last);
      last = next;
    }
    expect(last).toBe(0);
    expect(w.active).toBe(false);
  });

  it("fires at most once in its cooldown, however many lines a fling crosses", () => {
    const w = createWarp();
    w.step(chapterStart(1) - 0.001, WARP.fullSpeed, 1 / 60, false);
    // Three crossings 0.1 s apart at full speed: one warp, fading, not three.
    const seen = [1, 2, 3].map((i) => w.step(chapterStart(i) + 0.001, WARP.fullSpeed, 0.1, false));
    expect(seen[0]).toBe(1);
    expect(seen[1]).toBeLessThan(seen[0]);
    expect(seen[2]).toBeLessThan(seen[1]);
    // Once the cooldown is over, the next line fires again.
    w.step(chapterStart(3) + 0.002, 0, WARP.cooldown, false);
    expect(w.step(chapterStart(4) + 0.001, WARP.fullSpeed, 1 / 60, false)).toBe(1);
  });

  it("fades out within its time", () => {
    const w = createWarp();
    w.step(chapterStart(1) - 0.001, WARP.fullSpeed, 1 / 60, false);
    w.step(chapterStart(1) + 0.001, WARP.fullSpeed, 1 / 60, false);
    expect(w.step(chapterStart(1) + 0.001, 0, WARP.seconds, false)).toBe(0);
  });
});

describe("the chromatic aberration", () => {
  /** How far, in pixels, the red and blue channels split at a frame's corner. */
  const atCorner = (w: number, h: number) => caScale(w, h) * 0.5 * Math.hypot(w, h);

  it("splits the corners by at most 1.5 px at 1080p, in proportion on other screens, and nothing at the middle", () => {
    expect(CA.px).toBeLessThanOrEqual(1.5);
    expect(atCorner(1920, 1080)).toBeCloseTo(CA.px, 9);
    expect(atCorner(3840, 2160)).toBeCloseTo(CA.px * 2, 9);
    expect(atCorner(1080, 2400)).toBeCloseTo((CA.px * 2400) / 1080, 9);
  });

  it("opens wider with the warp, and only with it", () => {
    expect(CA.warpGain).toBeGreaterThan(1);
  });
});

describe("long jumps", () => {
  it("cuts a jump across two chapter lines, and flies one across a single line", () => {
    expect(isCut(0.01, chapterStart(2) + 0.01)).toBe(true);
    expect(isCut(0.01, chapterStart(1) + 0.01)).toBe(false);
    expect(isCut(0.99, 0.01)).toBe(true);
    expect(isCut(0.2, 0.2)).toBe(false);
  });

  it("a kick strikes at full strength even inside the cooldown, then fades to 0", () => {
    const w = createWarp();
    w.step(chapterStart(1) - 0.001, WARP.fullSpeed / 4, 1 / 60, false);
    expect(w.step(chapterStart(1) + 0.001, WARP.fullSpeed / 4, 1 / 60, false)).toBeGreaterThan(0); // a line, inside the cooldown from here
    w.kick();
    // The cut's frame: the camera jumped there, and the warp is at its peak.
    expect(w.step(chapterStart(5) + 0.001, 0, 1 / 60, true)).toBe(1);
    expect(w.active).toBe(true);
    let last = 1;
    for (let i = 0; i < 40; i++) {
      const next = w.step(chapterStart(5) + 0.001, 0, 1 / 60, false);
      expect(next).toBeLessThanOrEqual(last);
      last = next;
    }
    expect(last).toBe(0);
    expect(w.active).toBe(false);
  });
});
