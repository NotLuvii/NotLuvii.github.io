import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { SPANS, TOTAL_SPAN, chapterAt, chapterStart, globalT, tFromScroll } from "../src/lap/chapters";

/** Where stop i's section starts, in viewport heights from the top of the track. */
const cum = (i: number) => lap.stops.slice(0, i).reduce((a, s) => a + SPANS[s.id], 0);

describe("the lap's chapters", () => {
  it("has a span for every stop, and the total is their sum", () => {
    for (const s of lap.stops) expect(SPANS[s.id]).toBeGreaterThan(0);
    expect(TOTAL_SPAN).toBe(cum(lap.stops.length));
  });

  it("starts the first chapter at 0", () => {
    expect(chapterStart(0)).toBe(0);
  });

  it("lines each section's top up with its chapter's start, at any screen height", () => {
    for (const vh of [900, 640])
      for (let i = 0; i < lap.stops.length; i++) expect(tFromScroll(cum(i) * vh, vh)).toBeCloseTo(chapterStart(i), 12);
  });

  it("puts each chapter's start in that chapter, at its beginning", () => {
    for (let i = 0; i < lap.stops.length; i++) {
      const at = chapterAt(chapterStart(i));
      expect(at.index).toBe(i);
      expect(at.local).toBeCloseTo(0, 12);
    }
  });

  it("ends the lap at the end of the last chapter", () => {
    expect(chapterAt(1)).toEqual({ index: lap.stops.length - 1, local: 1 });
  });

  it("places a chapter's middle between its start and the next one's", () => {
    for (let i = 0; i < lap.stops.length - 1; i++) {
      expect(globalT(i, 0.5)).toBeGreaterThan(chapterStart(i));
      expect(globalT(i, 0.5)).toBeLessThan(chapterStart(i + 1));
    }
  });

  it("maps chapter-local progress back to itself", () => {
    for (let i = 0; i < lap.stops.length; i++)
      for (const l of [0.1, 0.5, 0.9]) {
        const at = chapterAt(globalT(i, l));
        expect(at.index).toBe(i);
        expect(at.local).toBeCloseTo(l, 9);
      }
  });

  it("clamps scroll above the top and past the end", () => {
    expect(tFromScroll(-50, 900)).toBe(0);
    expect(tFromScroll(1e9, 900)).toBe(1);
  });
});
