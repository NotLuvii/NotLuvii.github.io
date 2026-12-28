import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, globalT, type StopId } from "../src/lap/chapters";
import { gradeFor, GRADES, NEUTRAL } from "../src/lap/look/grade";
import { standsAt } from "./lap-stands";

const ids = lap.stops.map((s) => s.id) as StopId[];

describe("the grade per chapter", () => {
  it("is each chapter's own while its panels are read", () => {
    ids.forEach((id, i) => {
      for (let b = 0; b < BEATS[id]; b++) expect(gradeFor(globalT(i, standsAt(id, b))), id).toBe(GRADES[id]);
    });
  });

  it("goes from one chapter's to the next without a jump", () => {
    let was = gradeFor(0);
    for (let s = 1; s <= 8000; s++) {
      const g = gradeFor(s / 8000);
      for (const k of ["contrast", "saturation", "bloom"] as const) expect(Math.abs(g[k] - was[k]), `${k} at ${s / 8000}`).toBeLessThan(0.03);
      was = g;
    }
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
