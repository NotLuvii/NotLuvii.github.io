import { describe, expect, it } from "vitest";
import { globalT, SPANS, type StopId } from "../src/lap/chapters";
import { lap } from "../src/content";
import { catchAt } from "../src/lap/look/passage";
import { bounced, createBounce } from "../src/lap/set/bounce";
import { HELD } from "../src/lap/set/hover";

const run = (b: ReturnType<typeof createBounce>, at: { line?: number; x: number; size: number }, seconds: number, fps = 60) =>
  Array.from({ length: Math.round(seconds * fps) }, () => ({ ...b.step(at, 1 / fps) }));
const before = { line: 1, x: -0.02, size: 1 };
const after = { line: 1, x: 0.01, size: 1 };

describe("the car caught in the air", () => {
  it("goes on down past its place, comes back over it, and down again, less each time, as on a trampoline", () => {
    const b = createBounce();
    b.step(before, 1 / 60);
    const ys = run(b, after, 6).map((s) => s.y);
    const turns = ys.slice(1, -1).flatMap((y, i) => ((y - ys[i]) * (ys[i + 2] - y) < 0 ? [{ y, at: (i + 1) / 60 }] : []));
    expect(turns[0].y).toBeLessThan(-0.24);
    expect(turns[0].y).toBeGreaterThan(-0.36);
    expect(turns[1].y).toBeGreaterThan(0.12);
    expect(turns[1].y).toBeLessThan(0.2);
    expect(turns[2].y).toBeLessThan(-0.05);
    expect(turns[3].y).toBeGreaterThan(0.02);
    // Slowly enough to be seen: a second and a bit there and back.
    expect(turns[2].at - turns[0].at).toBeGreaterThan(0.95);
    expect(turns[2].at - turns[0].at).toBeLessThan(1.6);
    for (let i = 1; i < 5; i++) expect(Math.abs(turns[i].y)).toBeLessThan(Math.abs(turns[i - 1].y));
    expect(Math.abs(ys.at(-1)!)).toBeLessThan(0.02);
  });

  it("goes on in its own time, whatever the scroll does, and never jumps", () => {
    const b = createBounce();
    b.step(before, 1 / 60);
    let last = b.step(after, 1 / 60).y;
    for (const at of [...Array(20).fill(after), ...Array(20).fill({ line: undefined, x: 3, size: 0 }), ...Array(20).fill(before), ...Array(60).fill(after)]) {
      const { y } = b.step(at, 1 / 60);
      expect(Math.abs(y - last)).toBeLessThan(0.09);
      last = y;
    }
  });

  it("is only for a car that fell there: not one put there, or going back up", () => {
    for (const [from, to, cut] of [[{ ...before, x: -3 }, after, false], [before, after, true], [after, before, false], [before, { ...after, line: 2 }, false], [{ x: -0.02, size: 0 }, { x: 0.02, size: 0 }, false]] as const) {
      const b = createBounce();
      b.step(from, 1 / 60);
      expect(b.step(to, 1 / 60, cut)).toMatchObject({ y: 0, busy: false });
    }
    const b = createBounce();
    b.step(before, 1 / 60);
    run(b, after, 0.4);
    expect(b.still()).toMatchObject({ y: 0, busy: false });
  });

  it("goes the same way at any frame rate", () => {
    const at = (fps: number) => {
      const b = createBounce();
      b.step(before, 1 / fps);
      return run(b, after, 1, fps).at(-1)!.y;
    };
    expect(Math.abs(at(30) - at(144))).toBeLessThan(0.05);
  });

  it("moves the car where it hangs, and not one that stands", () => {
    const b = createBounce();
    b.step(before, 1 / 60);
    const s = run(b, after, 0.25).at(-1)!;
    expect(bounced(HELD, s, 1)).toEqual(HELD);
    const h = { free: 0.4, shift: [0, 0.1, 0], turn: [0, 0, 0], face: [0, 0, 0] } as const;
    const moved = bounced(h as never, s, 1);
    expect(moved.shift[1]).toBeCloseTo(0.1 + s.y, 6);
    expect(Math.abs(moved.turn[0])).toBeGreaterThan(0.01);
    expect(bounced(h as never, s, 0).shift[1]).toBeCloseTo(0.1, 6);
  });

  it("comes at the end of both falls and of the leap, which is a smaller one", () => {
    const order = lap.stops.map((s) => s.id) as StopId[];
    const met = order.flatMap((id, i) => {
      const xs = Array.from({ length: 300 }, (_, k) => catchAt(globalT(i, (k / 300) * Math.min(1, 1 / SPANS[id]))));
      return xs.some((a, k) => k > 0 && a.line === i && xs[k - 1].x < 0 && a.x >= 0) ? [[id, xs.at(-1)!.size]] : [];
    });
    expect(met.map((m) => m[0])).toEqual(["f1-simulator", "pit-lane", "paddock"]);
    expect(met[1][1]).toBeLessThan(met[0][1] as number);
  });
});
