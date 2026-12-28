import { describe, expect, it } from "vitest";
import { lap, pit } from "../src/content";
import { BEATS, chapterStart, panelFrom, SPANS, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import { passageAt } from "../src/lap/look/passage";
import { CLEAR, FADE, rolled, shown } from "../src/lap/panels";
import { LINES } from "../src/lap/path";

const ids = lap.stops.map((s) => s.id) as StopId[];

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
    for (const [id, n] of Object.entries(BEATS) as [StopId, number][])
      for (let b = 0; b < n; b++) {
        const length = panelFrom(id, b + 1) - panelFrom(id, b);
        // The camera's swings bring a panel, and take it, all at once.
        const swings = LINES.some((l) => l.stop === ids.indexOf(id));
        const edge = { opens: b === 0, ends: b === n - 1, comes: swings && b > 0, goes: swings && b < n - 1 };
        let full = 0;
        for (let s = 0; s < length; s += 0.01) if (shown(s, length, edge) === 1) full += 0.01;
        expect(full, `${id}, panel ${b + 1}`).toBeGreaterThan(0.45);
      }
  });

  it("the pit lane is quick: six screens for its three projects, and more of them for what they do than for their names", () => {
    expect(SPANS["pit-lane"]).toBeCloseTo(6, 9);
    pit.forEach((p, k) => {
      const [name, does, next] = [0, 1, 2].map((b) => panelFrom("pit-lane", 2 * k + b));
      expect(next - does, p.title).toBeGreaterThan(0.99);
      expect(does - name, p.title).toBeGreaterThan(0.69);
    });
  });

  it("one taller than the screen rolls from its top to its foot while it stands", () => {
    expect(rolled(FADE, 2, {})).toBe(0);
    expect(rolled(1, 2, {})).toBeCloseTo(0.5, 6);
    expect(rolled(2 - FADE, 2, {})).toBe(1);
  });
});
