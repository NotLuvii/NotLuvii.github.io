import { describe, expect, it } from "vitest";
import { createDeal, FEWEST, MOST } from "../src/lap/set/deal";
import { LINES } from "../src/lap/set/flow";
import { createWake, trail, windFor } from "../src/lap/set/wake";
import { rng } from "../src/lap/random";

const REST = { falls: false, flood: 0, climb: 0, steer: 0, speed: 0 };

describe("the air round the car", () => {
  it("goes back along it while it stands or drives, and faster as it drives", () => {
    const [stands, drives] = [windFor(REST), windFor({ ...REST, flood: 1 })];
    expect(stands[1]).toBe(0);
    expect(stands[2]).toBe(1);
    expect(drives[1]).toBe(0);
    expect(drives[2]).toBeGreaterThan(1.4);
    expect(windFor({ ...REST, speed: 150 })[2]).toBeGreaterThan(1.4);
  });
  it("goes up past it when it falls: what is loose trails straight above it", () => {
    const falls = windFor({ ...REST, falls: true, flood: 1 });
    expect(falls[1]).toBeGreaterThan(0.9);
    expect(falls[2]).toBeLessThan(0.15);
    // Five metres of a line end nearly five above where it leaves the car, not behind it.
    const end = trail(falls, 5);
    expect(end[1]).toBeGreaterThan(4);
    expect(Math.abs(end[2])).toBeLessThan(1.2);
    // While it stands they go straight back.
    expect(trail(windFor(REST), 5)).toEqual([0, 0, -5]);
  });
  it("goes down as the car leaps, up as it comes down again, and aside as it steers", () => {
    expect(windFor({ ...REST, climb: 1 })[1]).toBeLessThan(-0.2);
    expect(windFor({ ...REST, climb: -1 })[1]).toBeGreaterThan(0.4);
    expect(Math.sign(windFor({ ...REST, steer: 0.3 })[0])).toBe(-Math.sign(windFor({ ...REST, steer: -0.3 })[0]));
  });
  it("is caught up with late: as the car lands, the lines come down after it, past where they lie, and settle", () => {
    const w = createWake();
    w.put([0, 1, 0.1]);
    const seen: number[] = [];
    for (let i = 0; i < 180; i++) seen.push(w.step([0, 0, 1], 1 / 60)[1]);
    expect(seen[3]).toBeGreaterThan(0.5);
    expect(Math.min(...seen)).toBeLessThan(-0.05);
    expect(Math.abs(seen.at(-1)!)).toBeLessThan(0.01);
    // However long a frame takes.
    const slow = createWake();
    slow.put([0, 1, 0.1]);
    for (let i = 0; i < 12; i++) expect(Math.abs(slow.step([0, 0, 1], 0.25)[1])).toBeLessThan(1);
  });
});

describe("how many lines there are", () => {
  it("is random: another number each time, never too few to see nor all of them", () => {
    const d = createDeal(LINES, rng(7));
    const counts = new Set<number>();
    for (let k = 0; k < 40; k++) {
      d.again();
      expect(d.count).toBeGreaterThanOrEqual(FEWEST);
      expect(d.count).toBeLessThanOrEqual(MOST);
      counts.add(d.count);
      // On either side of the car, if there are two.
      const on = d.wanted();
      if (on.length > 1) for (const side of [0, 1]) expect(on.filter((i) => i % 2 === side).length).toBeGreaterThanOrEqual(1);
      expect(on).toHaveLength(d.count);
    }
    // Every number there can be comes up, and even the most leaves the bodywork to be seen.
    expect(counts.size).toBe(MOST - FEWEST + 1);
    expect(counts.size).toBeGreaterThan(2);
    expect(MOST).toBeLessThanOrEqual(3);
    expect(FEWEST).toBeGreaterThan(0);
  });
  it("changes by itself as well, one line coming as another goes, none of them at once", () => {
    const d = createDeal(LINES, rng(3));
    d.again(true);
    const first = d.wanted().join();
    let was = [...d.lit];
    const sets = new Set([first]);
    for (let i = 0; i < 60 * 20; i++) {
      d.step(1 / 60);
      d.lit.forEach((v, k) => {
        expect(Math.abs(v - was[k])).toBeLessThan(0.08);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      });
      was = [...d.lit];
      sets.add(d.wanted().join());
      expect(d.wanted().length).toBeGreaterThanOrEqual(FEWEST);
      expect(d.wanted().length).toBeLessThanOrEqual(MOST);
    }
    expect(sets.size).toBeGreaterThan(3);
  });
});
