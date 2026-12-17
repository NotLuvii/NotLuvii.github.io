import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { globalT } from "../src/lap/chapters";
import { circuit } from "../src/lap/circuit";
import { LANDMARKS } from "../src/lap/landmarks";
import { KEYFRAMES } from "../src/lap/path";
import { canvasSize, coverRect, frameAt, READING, type ToolStop } from "../src/lap/screens";

const stops = lap.stops.map((s) => s.id);
/** The landmark each tool's reading shot looks at: Sector 1's screen, Sector 2's timing tower (its screen
    stands beside it, in the same shot), Sector 3's camera bridge. */
const LOOKS_AT: Record<ToolStop, string> = { "scam-detection": "screen", "resume-analyzer": "tower", "vehicle-counter": "bridge" };

describe("the screens", () => {
  it("plays each recording across its reading window, first frame to last", () => {
    const w = READING["scam-detection"];
    expect(frameAt(w[0], w, 74)).toBe(0);
    expect(frameAt(w[1], w, 74)).toBe(73);
    expect(frameAt(0, w, 74)).toBe(0);
    expect(frameAt(1, w, 74)).toBe(73);
    for (let l = 0; l < 1; l += 0.01) expect(frameAt(l + 0.01, w, 74)).toBeGreaterThanOrEqual(frameAt(l, w, 74));
  });

  it("each window is where the camera looks at its landmark", () => {
    for (const [stop, [from, to]] of Object.entries(READING) as [ToolStop, [number, number]][]) {
      const i = stops.indexOf(stop);
      const l = LANDMARKS.find((l) => l.stop === stop && l.kind === LOOKS_AT[stop])!;
      const middle = circuit.at(l.u, l.side, l.height + l.size[1] / 2);
      const off = (k: (typeof KEYFRAMES)[number]) => Math.hypot(k.look[0] - middle[0], k.look[1] - middle[1], k.look[2] - middle[2]);
      const inside = KEYFRAMES.filter((k) => k.at >= globalT(i, from) - 1e-9 && k.at < globalT(i, to) - 1e-9);
      expect(inside.length, stop).toBeGreaterThanOrEqual(2);
      for (const k of inside) expect(off(k), `${stop} at ${k.at}`).toBeLessThan(1);
      const end = KEYFRAMES.find((k) => Math.abs(k.at - globalT(i, to)) < 1e-9);
      expect(end, `${stop}: a keyframe at the window's end`).toBeDefined();
      expect(off(end!), `${stop}: the window's end looks away`).toBeGreaterThan(1);
    }
  });

  it("fills a 16:9 face with a 16:10 view, without stretching, inside the frame", () => {
    const r = coverRect([1600, 1000], [400, 75, 1200, 750], 16 / 9);
    expect(r[2] / r[3]).toBeCloseTo(16 / 9, 3);
    expect(r[0]).toBeGreaterThanOrEqual(0);
    expect(r[1]).toBeGreaterThanOrEqual(0);
    expect(r[0] + r[2]).toBeLessThanOrEqual(1600);
    expect(r[1] + r[3]).toBeLessThanOrEqual(1000);
  });

  it("keeps the view's middle, and fills from the whole frame without a view", () => {
    const r = coverRect([1600, 1000], [400, 300, 400, 300], 16 / 9);
    expect(r[0] + r[2] / 2).toBeCloseTo(600, 6);
    expect(r[1] + r[3] / 2).toBeCloseTo(450, 6);
    const whole = coverRect([1600, 1000], null, 16 / 9);
    expect(whole[2]).toBe(1600);
    expect(whole[3]).toBeCloseTo(900, 6);
    expect(whole[1]).toBeCloseTo(50, 6);
    // A view near the frame's edge is moved inside it, never cut.
    const edge = coverRect([1600, 1000], [1300, 800, 300, 200], 16 / 9);
    expect(edge[0] + edge[2]).toBeLessThanOrEqual(1600 + 1e-9);
    expect(edge[1] + edge[3]).toBeLessThanOrEqual(1000 + 1e-9);
  });

  it("sizes the canvases by tier", () => {
    expect(canvasSize("screen", "low")).toEqual([512, 288]);
    expect(canvasSize("screen", "med")).toEqual([1024, 576]);
    expect(canvasSize("strip", "low")).toEqual([512, 94]);
    expect(canvasSize("strip", "high")).toEqual([1024, 188]);
  });
});
