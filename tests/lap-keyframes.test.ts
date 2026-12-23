import { describe, expect, it } from "vitest";
import { createPath, type Keyframe } from "../src/lap/keyframes";

const frames: Keyframe[] = [
  { at: 0, pos: [0, 2, 10], look: [0, 1, 0], fov: 50 },
  { at: 0.3, pos: [20, 4, -30], look: [30, 1, -60], fov: 45, roll: 5 },
  { at: 0.32, pos: [20, 4, -30], look: [10, 2, -70], fov: 45 },
  { at: 0.7, pos: [-10, 3, -90], look: [-20, 1, -120], fov: 55 },
  { at: 1, pos: [0, 2, -200], look: [0, 1, -230], fov: 50 },
];
const path = createPath(frames);

describe("the keyframe path", () => {
  it("passes through every keyframe", () => {
    for (const k of frames) {
      const p = path(k.at);
      for (let i = 0; i < 3; i++) {
        expect(p.pos[i]).toBeCloseTo(k.pos[i], 6);
        expect(p.look[i]).toBeCloseTo(k.look[i], 6);
      }
      expect(p.fov).toBeCloseTo(k.fov, 6);
      expect(p.roll).toBeCloseTo(k.roll ?? 0, 6);
    }
  });

  it("holds the first and last keyframes beyond the ends", () => {
    expect(path(-0.5).pos).toEqual(path(0).pos);
    expect(path(1.5).pos).toEqual(path(1).pos);
    expect(path(1.5).fov).toBe(path(1).fov);
  });

  it("moves continuously: no step between 1,000 even samples is over 5% of the path's size", () => {
    const pts = Array.from({ length: 1001 }, (_, i) => path(i / 1000).pos);
    const lo = [0, 1, 2].map((a) => Math.min(...pts.map((p) => p[a])));
    const hi = [0, 1, 2].map((a) => Math.max(...pts.map((p) => p[a])));
    const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    let worst = 0;
    for (let i = 1; i < pts.length; i++) worst = Math.max(worst, Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    expect(worst).toBeLessThan(0.05 * diag);
    expect(pts.every((p) => p.every(Number.isFinite))).toBe(true);
  });

  it("stays put between two keyframes at the same place", () => {
    for (const t of [0.305, 0.31, 0.315]) {
      const p = path(t).pos;
      expect(Math.hypot(p[0] - 20, p[1] - 4, p[2] + 30)).toBeLessThan(1e-6);
    }
  });

  it("refuses keyframes out of order, repeated or too few", () => {
    expect(() => createPath([frames[0]])).toThrow();
    expect(() => createPath([frames[1], frames[0]])).toThrow();
    expect(() => createPath([frames[0], { ...frames[1], at: 0 }])).toThrow();
  });

  it("focuses at the look point where no keyframe sets a focus", () => {
    for (const k of frames) expect(path(k.at).focus).toBeCloseTo(Math.hypot(k.look[0] - k.pos[0], k.look[1] - k.pos[1], k.look[2] - k.pos[2]), 6);
  });

  it("interpolates a set focus like the field of view, and holds it at the ends", () => {
    const focus = [9, 12, 12, 40, 30];
    const focused = createPath(frames.map((k, i) => ({ ...k, focus: focus[i] })));
    // The same numbers as fields of view: the curves must match.
    const asFov = createPath(frames.map((k, i) => ({ ...k, fov: focus[i] })));
    for (let i = 0; i <= 100; i++) expect(focused(i / 100).focus).toBeCloseTo(asFov(i / 100).fov, 9);
    expect(focused(0.3).focus).toBe(12);
    expect(focused(1.5).focus).toBe(30);
  });
});
