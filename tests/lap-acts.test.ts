import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { actsAt } from "../src/lap/acts";
import { chapterStart, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import { alone, passageAt } from "../src/lap/look/passage";

const ids = lap.stops.map((s) => s.id) as StopId[];
const at = (id: StopId, x: number) => chapterStart(ids.indexOf(id)) + x / (TOTAL_SPAN - 1);
const ts = Array.from({ length: 8001 }, (_, i) => i / 8000);

describe("the lap's two halves, by name", () => {
  it("are the projects, up to the pit lane, and then the experience", () => {
    expect(lap.acts.map((a) => ids.slice(ids.indexOf(a.at), ids.indexOf(a.at) + a.stops))).toEqual([["f1-simulator", "lap-delta", "vehicle-counter", "pit-lane"], ["paddock"]]);
  });

  it("each fills the screen as the car falls into it, and then stays beside the wordmark as long as it lasts", () => {
    expect(actsAt(0)).toEqual(["", ""]);
    expect(actsAt(at("f1-simulator", 0.1))).toEqual(["big", ""]);
    for (const id of ["f1-simulator", "lap-delta", "vehicle-counter", "pit-lane"] as const) expect(actsAt(at(id, 1))).toEqual(["small", ""]);
    expect(actsAt(at("paddock", 0.2))).toEqual(["", "big"]);
    expect(actsAt(at("paddock", 1))).toEqual(["", "small"]);
    expect(actsAt(1)).toEqual(["", ""]);
  });

  it("one at a time, and large only while there is nothing else to read", () => {
    for (const t of ts) {
      const now = actsAt(t);
      expect(now.filter(Boolean).length, `${t}`).toBeLessThanOrEqual(1);
      if (now.includes("big")) expect(alone(passageAt(t)), `${t}`).toBeGreaterThan(0.05);
    }
  });
});
