import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, chapterStart, globalT, type StopId } from "../src/lap/chapters";
import { passageAt } from "../src/lap/look/passage";
import { LOOKS } from "../src/lap/set/sets";

const ids = lap.stops.map((s) => s.id) as StopId[];

describe("the light between two chapters", () => {
  it("covers the whole frame on every chapter line, half turned from one hue to the next", () => {
    for (let i = 1; i < ids.length; i++)
      for (const t of [chapterStart(i) - 1e-6, chapterStart(i) + 1e-6]) {
        const p = passageAt(t);
        expect(p, ids[i]).toMatchObject({ flood: 1, from: ids[i - 1], to: ids[i] });
        expect(p.turn).toBeCloseTo(0.5, 2);
      }
  });

  it("is gone while any panel is read", () => {
    ids.forEach((id, i) => {
      for (let b = 0; b < BEATS[id]; b++) expect(passageAt(globalT(i, (b + 0.5) / BEATS[id])).flood, `${id} ${b}`).toBe(0);
    });
    expect(passageAt(0).flood).toBe(0);
    expect(passageAt(1).flood).toBe(0);
  });

  it("comes and goes smoothly: no step a reader could see as a cut", () => {
    let last = passageAt(0).flood;
    for (let s = 1; s <= 20_000; s++) {
      const { flood } = passageAt(s / 20_000);
      expect(Math.abs(flood - last), `t = ${s / 20_000}`).toBeLessThan(0.02);
      last = flood;
    }
  });

  it("joins chapters of different hues", () => {
    for (let i = 1; i < ids.length; i++) {
      const [a, b] = [LOOKS[ids[i - 1]].hue, LOOKS[ids[i]].hue];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `${ids[i - 1]} → ${ids[i]}`).toBeGreaterThan(0.1);
    }
  });
});
