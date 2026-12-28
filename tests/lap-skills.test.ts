import { describe, expect, it } from "vitest";
import { about, lap } from "../src/content";
import { chapterStart, screensAt, SPANS, type StopId } from "../src/lap/chapters";

const ids = lap.stops.map((s) => s.id) as StopId[];

describe("screens of scroll", () => {
  it("counts them from a stop's start", () => {
    ids.forEach((id, i) => {
      expect(screensAt(chapterStart(i), i)).toBeCloseTo(0, 9);
      if (i < ids.length - 1) expect(screensAt(chapterStart(i + 1), i)).toBeCloseTo(SPANS[id], 9);
    });
  });
});

describe("the skills on the car", () => {
  it("puts every skill on exactly one part, and none that isn't in the skills", () => {
    const placed = lap.car.skills.flatMap((s) => s.items as readonly string[]);
    expect([...placed].sort()).toEqual(about.skills.flatMap((g) => g.items).sort());
    expect(new Set(lap.car.skills.map((s) => s.part)).size).toBe(lap.car.skills.length);
  });
});
