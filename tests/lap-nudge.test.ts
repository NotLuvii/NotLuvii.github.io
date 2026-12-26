import { describe, expect, it } from "vitest";
import { createNudges, NUDGE } from "../src/lap/set/nudge";

type At = [number, number];
/** A sweep of the pointer past one thing standing at the picture's middle, from `from` to `to` in `takes` seconds, and
    then `rests` more. Gives how it stood at each frame. */
function sweep(from: At, to: At, { fps = 60, takes = 0.25, rests = 0.5, at = [0.5, 0.5] as At, share = 1 } = {}) {
  const nudges = createNudges();
  const seen: { at: readonly number[]; turn: readonly number[]; busy: boolean }[] = [];
  const frames = Math.round((takes + rests) * fps);
  nudges.step(from, 1.6, 1 / fps, [["nose", at, share]]);
  for (let i = 1; i <= frames; i++) {
    const u = Math.min(1, i / (takes * fps));
    nudges.step([from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u], 1.6, 1 / fps, [["nose", at, share]]);
    const n = nudges.of("nose");
    seen.push({ at: [...n.at], turn: [...n.turn], busy: nudges.busy });
  }
  return seen;
}
const far = (v: readonly number[]) => Math.hypot(...v);

describe("a weightless piece the pointer goes past", () => {
  it("is pushed the way the pointer goes, and turns", () => {
    const right = sweep([0.35, 0.49], [0.65, 0.49]).at(-1)!;
    expect(right.at[0]).toBeGreaterThan(0.08);
    expect(far(right.turn)).toBeGreaterThan(0.08);
    const up = sweep([0.5, 0.3], [0.5, 0.7]).at(-1)!;
    expect(up.at[1]).toBeGreaterThan(0.08);
    expect(Math.abs(up.at[0])).toBeLessThan(0.02);
  });

  it("is let be by a pointer that is far off, or holds still on it", () => {
    expect(far(sweep([0, 0.05], [0.2, 0.05]).at(-1)!.at)).toBeLessThan(0.002);
    expect(sweep([0.5, 0.5], [0.5, 0.5]).at(-1)).toEqual({ at: [0, 0], turn: [0, 0, 0], busy: false });
  });

  it("drifts on after it, and floats back to its place", () => {
    const seen = sweep([0.35, 0.49], [0.65, 0.49], { rests: 9 });
    const far1 = seen.map((s) => far(s.at));
    // Furthest a good while after the pointer has gone by.
    expect(far1.indexOf(Math.max(...far1)) / 60).toBeGreaterThan(0.5);
    expect(seen.at(-1)).toEqual({ at: [0, 0], turn: [0, 0, 0], busy: false });
    // And never in jumps.
    seen.slice(1).forEach((s, i) => expect(Math.hypot(s.at[0] - seen[i].at[0], s.at[1] - seen[i].at[1])).toBeLessThan(0.03));
  });

  it("goes no further than there is room for, however wildly it is pushed", () => {
    const nudges = createNudges();
    for (let i = 0; i < 1200; i++) {
      const x = 0.5 + 0.2 * Math.sin(i / 3) + 0.0002 * i;
      nudges.step([x, 0.5], 1.6, 1 / 60, [["nose", [0.5, 0.5], 1]]);
      const n = nudges.of("nose");
      expect(far(n.at)).toBeLessThanOrEqual(NUDGE.most + 1e-9);
      n.turn.forEach((t) => expect(Math.abs(t)).toBeLessThanOrEqual(NUDGE.turns + 1e-9));
    }
  });

  it("goes as far at any frame rate, and for a slow hand and a quick one", () => {
    const at = (o: object) => Math.max(...sweep([0.3, 0.5], [0.7, 0.5], { rests: 2, ...o }).map((s) => far(s.at)));
    expect(at({ fps: 30 })).toBeCloseTo(at({ fps: 144 }), 1.6);
    expect(at({ takes: 0.05 })).toBeCloseTo(at({ takes: 0.4 }), 1);
  });

  it("only gives as much as it is loose", () => {
    expect(far(sweep([0.35, 0.49], [0.65, 0.49], { share: 0 }).at(-1)!.at)).toBe(0);
    expect(far(sweep([0.35, 0.49], [0.65, 0.49], { share: 0.3 }).at(-1)!.at)).toBeLessThan(0.5 * far(sweep([0.35, 0.49], [0.65, 0.49]).at(-1)!.at));
  });

  it("knows nothing of a pointer that comes back in elsewhere", () => {
    const nudges = createNudges();
    nudges.step([0.1, 0.5], 1.6, 1 / 60, [["nose", [0.5, 0.5], 1]]);
    nudges.step(null, 1.6, 1 / 60, [["nose", [0.5, 0.5], 1]]);
    nudges.step([0.9, 0.5], 1.6, 1 / 60, [["nose", [0.5, 0.5], 1]]);
    expect(nudges.busy).toBe(false);
  });
});
