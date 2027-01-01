import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pit } from "../src/content";
import { chapterAt, globalT } from "../src/lap/chapters";
import { screenFrame } from "../src/lap/screens";
import { STOP_IDS } from "../src/lap/sound/mix";
import { catchCue, cuesBetween, finishCues, VERDICT_LOCAL, type Cue } from "../src/lap/sound/cues";

const PROJECTS = pit.length;
/** The cues heard on a steady drive from `a` to `b` in `steps` frames, counted by name. */
function drive(a: number, b: number, steps = 4000) {
  const n: Partial<Record<Cue, number>> = {};
  let prev = a;
  for (let k = 1; k <= steps; k++) {
    const t = a + ((b - a) * k) / steps;
    for (const c of cuesBetween(prev, t)) n[c] = (n[c] ?? 0) + 1;
    prev = t;
  }
  return n;
}

describe("the lap's moments, between two points of it", () => {
  it("a steady lap forward sounds each moment once", () => {
    expect(drive(0, 1)).toEqual({ sector: 6, verdict: 1, garage: PROJECTS, finish: 1 });
  });

  it("going backwards sounds the sector lines, and nothing at the grid", () => {
    expect(drive(1, 0)).toEqual({ sector: 6 });
  });

  it("a cut sounds one whoosh and the arrival", () => {
    expect(cuesBetween(globalT(0, 0.2), globalT(6, 0.1))).toEqual(["sector", "finish"]);
    expect(cuesBetween(globalT(6, 0.5), globalT(0, 0))).toEqual(["sector"]);
    expect(cuesBetween(globalT(0, 0.5), globalT(4, 0.5))).toEqual(["sector"]);
  });

  it("standing still sounds nothing", () => {
    expect(cuesBetween(0.3, 0.3)).toEqual([]);
  });

  it("the finish sounds each lamp, and the launch once", () => {
    const at = (lit: number, gone = 0) => ({ lit, gone });
    expect(finishCues(at(0), at(1))).toEqual(["light"]);
    expect(finishCues(at(5), at(0, 0.1))).toEqual(["launch"]);
    expect(finishCues(at(0, 0.1), at(0, 0.4))).toEqual([]);
    // Scrolled back: nothing sounds as it is undone.
    for (const [a, b] of [[at(0, 0.4), at(0, 0.1)], [at(0, 0.1), at(3)], [at(3), at(1)], [at(2), at(2)]]) expect(finishCues(a, b)).toEqual([]);
  });

  it("the car sounds as it comes down: from the drop into the first sector, where it is caught in the air, and from the leap onto the pit lane, on the way forward only", () => {
    const caught = (a: number, b: number, steps = 4000) => {
      const at: string[] = [];
      for (let k = 1; k <= steps; k++) {
        const [from, to] = [a + ((b - a) * (k - 1)) / steps, a + ((b - a) * k) / steps];
        if (catchCue(from, to).length) at.push(STOP_IDS[chapterAt(to).index]);
      }
      return at;
    };
    // The paddock has only its music, and the road that comes up to the car at the finish is no fall.
    expect(caught(0, 1)).toEqual(["f1-simulator", "pit-lane"]);
    expect(caught(1, 0)).toEqual([]);
    // Put past it at once, it didn't fall.
    expect(catchCue(0, globalT(1, 0.5))).toEqual([]);
  });

  it("the verdict sounds where the recording shows it", () => {
    const { desktop, result } = JSON.parse(readFileSync("public/sequences/pit/manifest.json", "utf8"));
    expect(screenFrame("pit-lane", VERDICT_LOCAL + 0.002, desktop)).toBe(result.scam.at);
    expect(screenFrame("pit-lane", VERDICT_LOCAL - 0.012, desktop)).toBeLessThan(result.scam.at);
    expect(cuesBetween(globalT(4, VERDICT_LOCAL - 0.01), globalT(4, VERDICT_LOCAL + 0.01))).toEqual(["verdict"]);
  });
});
