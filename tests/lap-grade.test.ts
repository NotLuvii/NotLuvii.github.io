import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { globalT, type StopId } from "../src/lap/chapters";
import { gradeFor, GRADES, NEUTRAL } from "../src/lap/look/grade";

const ids = lap.stops.map((s) => s.id) as StopId[];

describe("the grade per chapter", () => {
  it("is each chapter's own, all through it", () => {
    ids.forEach((id, i) => {
      for (const local of [0.01, 0.5, 0.99]) expect(gradeFor(globalT(i, local)), id).toBe(GRADES[id]);
    });
  });

  it("only settles how the picture prints: no chapter's is far from neutral", () => {
    for (const id of ids) {
      const g = GRADES[id];
      expect(Math.abs(g.contrast - 1), id).toBeLessThanOrEqual(0.15);
      expect(Math.abs(g.saturation - 1), id).toBeLessThanOrEqual(0.15);
      expect(g.bloom, id).toBeGreaterThanOrEqual(0);
      expect(g.bloom, id).toBeLessThanOrEqual(1.5);
    }
  });

  it("barely blooms in the white garage, where everything is bright", () => {
    expect(GRADES.paddock.bloom).toBeLessThan(0.3);
  });

  it("with ?grade=none is neutral everywhere", () => {
    for (const t of [0, 0.3, 0.9, 1]) expect(gradeFor(t, "none")).toBe(NEUTRAL);
  });
});
