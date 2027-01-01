import { describe, expect, it } from "vitest";
import { css, LENS_PX, type Pose3, pose3, project, type Side } from "../src/lap/pages";

const REST = { at: 1, way: 1 as const, speed: 0, free: true };
const SIDES: Side[] = ["left", "right", "beside", "foot", "whole"];
const [W, H] = [1440, 900];
/** Where each side's words stand on a page that isn't turned. */
const BOX: Record<Side, [number, number, number, number]> = { left: [48, 250, 550, 650], beside: [48, 250, 480, 650], right: [890, 250, 1392, 650], foot: [48, 640, 1300, 810], whole: [48, 80, 1392, 810] };
const corners = (side: Side, p: Pose3) => {
  const [l, t, r, b] = BOX[side];
  return ([[l, t], [r, t], [r, b], [l, b]] as const).map(([x, y]) => project(p, x, y, W, H));
};

describe("a page of words in the room", () => {
  it("lies flat to be read, once the scroll has come to rest", () => {
    for (const side of SIDES) {
      const p = pose3(side, REST);
      expect(Math.abs(p.yaw) + Math.abs(p.pitch) + Math.abs(p.z), side).toBe(0);
      expect(css(p), side).toBe("none");
    }
  });
  it("turns towards the car while it is scrolled, a little: one side of it is nearer than the other, and it is still easily read", () => {
    for (const side of SIDES) {
      const p = pose3(side, { ...REST, speed: 1 });
      if (side !== "whole") expect(Math.abs(p.yaw) + Math.abs(p.pitch), side).toBeGreaterThan(5);
      expect(Math.abs(p.yaw) + Math.abs(p.pitch), side).toBeLessThan(15);
      // Its words are as large as they were laid out, give or take a tenth.
      const [a, b, c, d] = corners(side, p);
      // Their margin is the header's.
      if (side !== "whole") expect(side === "right" ? b[0] : (a[0] + d[0]) / 2, side).toBeCloseTo(side === "right" ? BOX.right[2] : 48, -1.2);
      const [l, t, r, u] = BOX[side];
      expect((b[0] - a[0] + c[0] - d[0]) / 2 / (r - l), side).toBeGreaterThan(0.88);
      expect((d[1] - a[1] + c[1] - b[1]) / 2 / (u - t), side).toBeGreaterThan(0.88);
    }
  });
  it("turns further the faster it is scrolled, either way, and no word of it leaves the screen", () => {
    for (const side of SIDES) {
      const turn = (speed: number) => { const p = pose3(side, { ...REST, speed }); return Math.hypot(p.yaw, p.pitch); };
      for (const way of [-1, 1]) for (const [a, b] of [[0, 0.1], [0.1, 0.3], [0.3, 0.6]]) expect(turn(way * b), `${side} ${way * b}`).toBeGreaterThan(turn(way * a));
      for (const speed of [-1, -0.4, 0.4, 1])
        for (const [a, b] of corners(side, pose3(side, { ...REST, speed }))) {
          expect(a, `${side} ${speed}`).toBeGreaterThan(8);
          expect(a, `${side} ${speed}`).toBeLessThan(W - 8);
          expect(b, `${side} ${speed}`).toBeGreaterThan(48);
          expect(b, `${side} ${speed}`).toBeLessThan(H - 40);
        }
    }
  });
  it("comes from far off and goes out past the lens, and back the same way", () => {
    for (const side of SIDES) {
      const coming = [0, 0.25, 0.5, 0.75, 1].map((at) => pose3(side, { ...REST, at }).z);
      const going = [1, 0.75, 0.5, 0.25, 0].map((at) => pose3(side, { ...REST, at, way: -1 }).z);
      expect(coming[0], side).toBeLessThan(-600);
      expect(coming[4]).toBeCloseTo(0);
      expect(going[4], side).toBeGreaterThan(400);
      for (const run of [coming, going]) for (let i = 1; i < 5; i++) expect(run[i]).toBeGreaterThan(run[i - 1]);
      // Never through it: what is behind a lens would come back upside down.
      for (const [x, y] of [[0, 0], [W, 0], [W, H], [0, H]]) expect(project(pose3(side, { ...REST, at: 0, way: -1, speed: 1 }), x, y, W, H)[2]).toBeGreaterThan(0.12);
    }
  });
  it("lies flat where it can't be free: on a phone, or longer than the screen", () => {
    for (const side of SIDES) expect(pose3(side, { ...REST, speed: 1, free: false })).toMatchObject({ yaw: 0, pitch: 0, z: 0 });
    expect(pose3("beside", { ...REST, at: 0, free: false }).z).toBeLessThan(-300);
  });
  it("is written for the page only when it isn't flat, so that words at rest stay as sharp as they were", () => {
    expect(css(pose3("left", { ...REST, speed: 0.001 }))).toBe("none");
    expect(css(pose3("left", { ...REST, speed: 0.5 }))).toMatch(/^translateZ\(0\.0px\) rotateX\(.*deg\) rotateY\(.*deg\)$/);
    expect(LENS_PX).toBeGreaterThan(900);
  });
});
