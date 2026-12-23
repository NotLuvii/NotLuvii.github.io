import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, chapterStart, globalT, screensAt, type StopId } from "../src/lap/chapters";
import { APART, passageAt, REACH, runAt } from "../src/lap/look/passage";
import { LOOKS, mixLook } from "../src/lap/set/sets";

const ids = lap.stops.map((s) => s.id) as StopId[];
const ts = Array.from({ length: 20_001 }, (_, s) => s / 20_000);

describe("the drive from one section to the next", () => {
  it("is at full speed on every chapter line, the gantry over the car, the colour half turned", () => {
    for (let i = 1; i < ids.length; i++)
      for (const t of [chapterStart(i) - 1e-7, chapterStart(i) + 1e-7]) {
        const p = passageAt(t);
        expect(p, ids[i]).toMatchObject({ from: ids[i - 1], to: ids[i] });
        expect(p.flood).toBeCloseTo(1, 3);
        expect(p.turn).toBeCloseTo(0.5, 2);
        expect(Math.abs(p.gate!)).toBeLessThan(0.1);
      }
  });

  it("stands still while any panel is read", () => {
    ids.forEach((id, i) => {
      for (let b = 0; b < BEATS[id]; b++) {
        const p = passageAt(globalT(i, (b + 0.5) / BEATS[id]));
        expect([p.flood, p.push, p.gate], `${id} ${b}`).toEqual([0, 0, undefined]);
        expect(p.sets).toEqual([{ id, z: 0 }]);
      }
    });
  });

  it("leaves one set behind and brings the next from ahead, both out of sight when they change", () => {
    for (let i = 1; i < ids.length; i++) {
      const { sets } = passageAt(chapterStart(i));
      expect(sets.map((s) => s.id)).toEqual([ids[i - 1], ids[i]]);
      expect(sets[0].z).toBeCloseTo(-APART / 2, 1);
      expect(sets[1].z).toBeCloseTo(APART / 2, 1);
      expect(APART / 2).toBeGreaterThan(28);
    }
  });

  it("only ever goes forward as the lap does, one stretch of road a line", () => {
    let last = -1e-9;
    for (const t of ts) {
      const run = runAt(t);
      expect(run).toBeGreaterThanOrEqual(last - 1e-6);
      last = run;
    }
    expect(runAt(1)).toBeCloseTo(APART * (ids.length - 1), 6);
  });

  it("pulls away, then brakes, and never lurches", () => {
    let was = passageAt(0);
    for (const t of ts) {
      const p = passageAt(t);
      expect(Math.abs(p.flood - was.flood), `t = ${t}`).toBeLessThan(0.02);
      expect(Math.abs(p.push - was.push), `t = ${t}`).toBeLessThan(0.04);
      was = p;
      const i = ids.indexOf(p.to);
      const x = screensAt(t, i);
      if (p.flood > 0.02 && Math.abs(x) < REACH) expect(Math.sign(p.push), `t = ${t}`).toBe(Math.abs(x) < 1e-3 ? Math.sign(p.push) : -Math.sign(x));
    }
  });

  it("joins chapters of different hues, and blends all of a look between them", () => {
    for (let i = 1; i < ids.length; i++) {
      const [a, b] = [LOOKS[ids[i - 1]], LOOKS[ids[i]]];
      expect(Math.hypot(a.hue[0] - b.hue[0], a.hue[1] - b.hue[1], a.hue[2] - b.hue[2]), `${ids[i - 1]} → ${ids[i]}`).toBeGreaterThan(0.1);
      const m = mixLook(a, b, 0.5);
      expect(m.hue[0]).toBeCloseTo((a.hue[0] + b.hue[0]) / 2, 9);
      expect(m.rig.key.power).toBeCloseTo((a.rig.key.power + b.rig.key.power) / 2, 9);
      // What can't be halfway changes on the line, in the gantry's shadow.
      expect(mixLook(a, b, 0.49).studio).toBe(a.studio);
      expect(m.studio).toBe(b.studio);
    }
  });
});
