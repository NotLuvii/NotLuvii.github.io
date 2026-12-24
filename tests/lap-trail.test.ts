import { describe, expect, it } from "vitest";
import { createTrail, TRAIL } from "../src/lap/trail";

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
