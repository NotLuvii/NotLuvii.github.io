import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, chapterStart, SPANS, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import { passageAt } from "../src/lap/look/passage";
import { CLEAR, FADE, rolled, shown } from "../src/lap/panels";

describe("a panel over the lap", () => {
  it("stands in full in the middle of its share, and is gone at both ends", () => {
    expect(shown(0, 1.8, {})).toBe(0);
    expect(shown(0.9, 1.8, {})).toBe(1);
    expect(shown(1.8, 1.8, {})).toBe(0);
    expect(shown(-1, 1.8, {})).toBe(0);
    expect(shown(3, 1.8, {})).toBe(0);
  });

  it("the lap's first is there from the start, and its last stays", () => {
    expect(shown(0, 2, { first: true, opens: true })).toBe(1);
    expect(shown(2, 2, { last: true, ends: true })).toBe(1);
  });

  it("keeps clear of a chapter line, and stands in full only once the car has all but stopped", () => {
    expect(shown(CLEAR, 1.8, { opens: true })).toBe(0);
    expect(shown(1.8 - CLEAR, 1.8, { ends: true })).toBe(0);
    for (let i = 1; i < lap.stops.length; i++)
      for (const side of [-1, 1]) {
        const at = chapterStart(i) + (side * (CLEAR + FADE)) / (TOTAL_SPAN - 1);
        expect(passageAt(at).flood, lap.stops[i].id).toBeLessThan(0.03);
      }
  });

  it("two neighbours are never both on: one has gone before the next comes", () => {
    for (let s = 0; s <= 3.6; s += 0.01) expect(Math.min(shown(s, 1.8, {}), shown(s - 1.8, 1.8, {})), `${s}`).toBe(0);
  });

  it("has time to be read: every panel stands in full for at least half a screen of scroll", () => {
    for (const [id, n] of Object.entries(BEATS) as [StopId, number][]) {
      const share = SPANS[id] / n;
      expect(share - 2 * FADE - (n === 1 ? 2 : 1) * CLEAR, id).toBeGreaterThan(0.45);
    }
  });

  it("one taller than the screen rolls from its top to its foot while it stands", () => {
    expect(rolled(FADE, 2, {})).toBe(0);
    expect(rolled(1, 2, {})).toBeCloseTo(0.5, 6);
    expect(rolled(2 - FADE, 2, {})).toBe(1);
  });
});
