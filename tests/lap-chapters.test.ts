import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { SPANS, TOTAL_SPAN, chapterAt, chapterFromScroll, chapterStart, globalT, scrollFromT, tFromBounds, tFromScroll } from "../src/lap/chapters";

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

describe("scroll and progress, from where the sections really are", () => {
  // Seven stops laid out at their spans on a 900px screen, so the track ends one screen before its foot.
  const vh = 900;
  const exact = (() => {
    const tops: number[] = [];
    let y = 0;
    for (const s of lap.stops) {
      tops.push(y);
      y += SPANS[s.id] * vh;
    }
    return { tops, end: y - vh };
  })();

  it("agrees with the spans when every section is exactly its span", () => {
    for (const y of [0, 1234, 9000, 15000, exact.end - 1]) expect(tFromBounds(y, exact)).toBeCloseTo(tFromScroll(y, vh), 9);
  });

  it("puts each section's top at its chapter's start, and the foot at 1, even when a section has grown", () => {
    // Large text: the pit lane runs 1,300px longer than its span.
    const grown = { tops: exact.tops.map((t, i) => (i > 4 ? t + 1300 : t)), end: exact.end + 1300 };
    grown.tops.forEach((top, i) => expect(tFromBounds(top, grown)).toBeCloseTo(chapterStart(i), 9));
    expect(tFromBounds(grown.end, grown)).toBe(1);
    expect(tFromBounds(grown.end + 50, grown)).toBe(1);
    expect(tFromBounds(-50, grown)).toBe(0);
  });

  it("turns progress back into the same scroll position", () => {
    for (const y of [0, 450, 5000, 13333.5, exact.end]) expect(scrollFromT(tFromBounds(y, exact), exact)).toBeCloseTo(y, 6);
  });

  it("names the chapter on screen, forgiving a pixel of rounding at a section's top", () => {
    expect(chapterFromScroll(exact.tops[3], exact)).toBe(3);
    expect(chapterFromScroll(exact.tops[3] - 0.6, exact)).toBe(3);
    expect(chapterFromScroll(exact.tops[3] - 2, exact)).toBe(2);
    expect(chapterFromScroll(exact.end, exact)).toBe(6);
    expect(chapterFromScroll(-10, exact)).toBe(0);
  });
});
