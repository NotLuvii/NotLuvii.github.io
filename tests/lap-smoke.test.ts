import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import type { StopId } from "../src/lap/chapters";
import { DEPTH } from "../src/lap/look/passage";
import { billows, createSmokeDrift, NOISE, PERIOD, SMOKE } from "../src/lap/look/smoke";
import { MOTES } from "../src/lap/set/dust";
import { LOOKS, mixLook, PIT_LOOKS } from "../src/lap/set/sets";

const ids = lap.stops.map((s) => s.id) as StopId[];
const dark = [...ids.filter((i) => i !== "paddock" && i !== "pit-lane").map((i) => [i, LOOKS[i]] as const), ...PIT_LOOKS.map((l, k) => [`pit ${k}`, l] as const)];

describe("the smoke the light is seen in", () => {
  it("hangs in every dark section, each lit from its own place, and never in the paddock", () => {
    for (const [id, l] of dark) {
      expect(l.smoke.amount, id).toBeGreaterThan(0.4);
      expect(l.smoke.beams, id).toHaveLength(SMOKE.beams);
      // From over the car, out of the picture: a beam that began in it would want a lamp to be seen there. Where the start
      // lights hang before the car, they are that lamp.
      for (const b of l.smoke.beams) {
        if (id === "grid" || id === "contact") expect(b.at[2], id).toBeGreaterThan(4);
        else expect(b.at[1], id).toBeGreaterThanOrEqual(5);
      }
    }
    // The grid and the finish are the same place, under the same start lights.
    expect(LOOKS.contact.smoke.beams.map((b) => b.at)).toEqual(LOOKS.grid.smoke.beams.map((b) => b.at));
    expect(new Set(dark.map(([, l]) => JSON.stringify(l.smoke.beams.map((b) => [b.at, b.to])))).size).toBe(dark.length - 1);
    expect(LOOKS.paddock.smoke.amount).toBe(0);
  });

  it("shows one lamp a section, that comes down on the car; two only where two laps are set side by side", () => {
    for (const [id, l] of dark) {
      const lit = l.smoke.beams.filter((b) => b.power > 0);
      expect(lit, id).toHaveLength(id === "lap-delta" ? 2 : 1);
      for (const b of lit) {
        expect(Math.hypot(b.to[0], b.to[2]), id).toBeLessThan(0.5);
        expect(b.to[1], id).toBeLessThan(1);
        // In the section's colour, as everything else is that is lit there.
        expect(b.color, id).toEqual(l.hue);
      }
    }
  });

  it("goes over from one section's to the next with the rest of the look", () => {
    const half = mixLook(LOOKS.grid, LOOKS["f1-simulator"], 0.5).smoke;
    expect(half.beams).toHaveLength(SMOKE.beams);
    expect(half.beams[0].at[0]).toBeCloseTo((LOOKS.grid.smoke.beams[0].at[0] + LOOKS["f1-simulator"].smoke.beams[0].at[0]) / 2);
  });

  it("drifts without a leap, also where a drop ends and its height begins again", () => {
    expect(DEPTH % PERIOD).toBe(0);
    const d = createSmokeDrift();
    let was = d.step([0.1, 0.05, 0.6], 0, 0, 1 / 60);
    for (let i = 0; i < 3000; i++) {
      const now = d.step([0.1, 0.05, 0.6], 0, 0, 1 / 60);
      for (const a of [0, 1, 2]) {
        expect(Math.abs(now[a])).toBeLessThan(PERIOD);
        const by = Math.abs(now[a] - was[a]);
        expect(Math.min(by, PERIOD - by)).toBeLessThan(0.02);
      }
      was = now;
    }
    const [before, after] = [d.step([0, 0, 0], DEPTH - 0.001, 0, 0)[1], d.step([0, 0, 0], 0, 0, 0)[1]];
    const by = Math.abs(before - after);
    expect(Math.min(by, PERIOD - by)).toBeLessThan(0.01);
  });

  it("is uneven, with clear air in it, and has no seam where it repeats", () => {
    const n = billows();
    const at = (x: number, y: number, z: number) => n[(z % NOISE) * NOISE * NOISE + (y % NOISE) * NOISE + (x % NOISE)];
    expect(Math.max(...n) - Math.min(...n)).toBeGreaterThan(150);
    const steps = (x: number) => { let s = 0; for (let y = 0; y < NOISE; y++) for (let z = 0; z < NOISE; z++) s += Math.abs(at(x, y, z) - at(x + 1, y, z)); return s; };
    const inside = Math.max(...Array.from({ length: NOISE - 1 }, (_, x) => steps(x)));
    expect(steps(NOISE - 1)).toBeLessThanOrEqual(inside * 1.1);
    expect(billows()).toEqual(n);
  });
});

describe("what floats by the lens", () => {
  it("there are a few large ones, out of focus, before the small and the far", () => {
    const [near] = MOTES;
    expect(near.box).toBeLessThan(8);
    expect(near.size[1]).toBeGreaterThan(MOTES[1].size[1] * 1.5);
    expect(near.full).toBeLessThan(150);
  });
});
