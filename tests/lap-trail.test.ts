import { describe, expect, it } from "vitest";
import { createTrail, ribbon, smooth, TRAIL } from "../src/lap/trail";

describe("the light that trails the pointer", () => {
  it("runs from thin and faint at its end to full at the pointer, and is gone soon after it stops", () => {
    const trail = createTrail();
    for (let i = 0; i <= 20; i++) trail.add(i * 10, 0, i * 8);
    const line = trail.at(160);
    expect(line.length).toBeGreaterThan(8);
    expect(line.at(-1)!.x).toBe(200);
    expect(line.at(-1)!.life).toBe(1);
    for (let i = 1; i < line.length; i++) expect(line[i].life).toBeGreaterThanOrEqual(line[i - 1].life);
    expect(line[0].life).toBeLessThan(0.7);
    expect(trail.at(160 + TRAIL.lasts + 1)).toEqual([]);
  });
  /** The sharpest corner of a line, in degrees. */
  const corner = (l: readonly { x: number; y: number }[]) =>
    Math.max(
      ...l.slice(1, -1).map((p, i) => {
        const turn = Math.atan2(l[i + 2].y - p.y, l[i + 2].x - p.x) - Math.atan2(p.y - l[i].y, p.x - l[i].x);
        return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * (180 / Math.PI);
      })
    );
  /** A fast loop as a slow mouse reports it: a place every 60 px or so, on whole pixels. */
  const loop = Array.from({ length: 21 }, (_, i) => ({ x: Math.round(300 + 200 * Math.cos(i * 0.3)), y: Math.round(300 + 200 * Math.sin(i * 0.3)), life: i / 20 }));

  it("curves between the places the mouse reported, with no corner to see, and still ends at the pointer", () => {
    expect(corner(loop)).toBeGreaterThan(15);
    const line = smooth(loop);
    expect(corner(line)).toBeLessThan(4);
    for (let i = 1; i < line.length; i++) {
      expect(Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y)).toBeLessThan(8);
      expect(line[i].life).toBeGreaterThanOrEqual(line[i - 1].life);
    }
    expect(line.at(-1)).toEqual(loop.at(-1));
    // It keeps to the way the hand went.
    for (const p of line) expect(Math.abs(Math.hypot(p.x - 300, p.y - 300) - 200)).toBeLessThan(6);
  });
  it("a shaking hand's small steps are evened out", () => {
    const shaky = Array.from({ length: 40 }, (_, i) => ({ x: i * 6, y: i % 2 ? 2 : 0, life: i / 39 }));
    expect(corner(shaky)).toBeGreaterThan(30);
    expect(corner(smooth(shaky).slice(4, -4))).toBeLessThan(8);
  });
  it("a pointer that hardly moved, or stood still, is no trouble", () => {
    expect(smooth([])).toEqual([]);
    expect(smooth([{ x: 5, y: 5, life: 1 }])).toEqual([{ x: 5, y: 5, life: 1 }]);
    const still = smooth(Array.from({ length: 6 }, () => ({ x: 5, y: 5, life: 1 })));
    for (const p of still) expect([p.x, p.y]).toEqual([5, 5]);
  });
  it("is full at the pointer, round there, and narrows to nothing", () => {
    const line = smooth(loop);
    const edge = ribbon(line, 16);
    const head = loop.at(-1)!;
    // Round the pointer the outline is half its width away on every side but where the line comes in.
    const ahead = edge.filter(([x, y]) => Math.abs(Math.hypot(x - head.x, y - head.y) - 8) < 0.2);
    expect(ahead.length).toBeGreaterThan(8);
    expect(Math.hypot(edge[0][0] - line[0].x, edge[0][1] - line[0].y)).toBeLessThan(0.5);
    for (const [x, y] of edge) expect(Number.isFinite(x + y)).toBe(true);
    // Halfway along its life it is still more than a hair.
    const mid = line.findIndex((p) => p.life >= 0.5);
    expect(Math.hypot(edge[mid][0] - line[mid].x, edge[mid][1] - line[mid].y)).toBeGreaterThan(3);
  });
  it("a click throws sparks that fall and burn out", () => {
    const trail = createTrail();
    trail.burst(50, 50, 0);
    const [early, late] = [trail.sparks(100), trail.sparks(400)];
    expect(early.length).toBe(TRAIL.sparks);
    for (const s of early) expect(Math.hypot(s.x - 50, s.y - 50)).toBeGreaterThan(2);
    const y = (l: typeof early) => l.reduce((n: number, s) => n + s.y, 0) / l.length;
    expect(y(late)).toBeGreaterThan(y(early));
    expect(trail.sparks(TRAIL.burns + 1)).toEqual([]);
    expect(trail.busy(TRAIL.burns + 1)).toBe(false);
  });
});
