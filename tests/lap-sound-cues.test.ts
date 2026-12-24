import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BEATS, globalT } from "../src/lap/chapters";
import { screenFrame } from "../src/lap/screens";
import { cuesBetween, finishCues, landingCue, VERDICT_LOCAL, type Cue } from "../src/lap/sound/cues";

const PROJECTS = BEATS["pit-lane"];
/** The cues heard on a steady drive from `a` to `b` in `steps` frames, counted by name. */
function drive(a: number, b: number, steps = 4000) {
  const n: Partial<Record<Cue, number>> = {};
  let prev = a;
  for (let k = 1; k <= steps; k++) {
    const t = a + ((b - a) * k) / steps;
    for (const c of cuesBetween(prev, t, PROJECTS)) n[c] = (n[c] ?? 0) + 1;
    prev = t;
  }
  return n;
}

describe("the lap's moments, between two points of it", () => {
  it("a steady lap forward sounds each moment once", () => {
    expect(drive(0, 1)).toEqual({ sector: 6, verdict: 1, garage: PROJECTS, finish: 1, downshift: 2 });
  });

  it("going backwards sounds the sector lines, and the lights back at the grid", () => {
    expect(drive(1, 0)).toEqual({ sector: 6, lights: 1 });
  });

  it("a cut sounds one whoosh and the arrival", () => {
    expect(cuesBetween(globalT(0, 0.2), globalT(6, 0.1), PROJECTS)).toEqual(["sector", "finish"]);
    expect(cuesBetween(globalT(6, 0.5), globalT(0, 0), PROJECTS)).toEqual(["sector", "lights"]);
    expect(cuesBetween(globalT(0, 0.5), globalT(4, 0.5), PROJECTS)).toEqual(["sector"]);
  });

  it("standing still sounds nothing", () => {
    expect(cuesBetween(0.3, 0.3, PROJECTS)).toEqual([]);
  });

  it("the finish sounds each lamp, and the launch once", () => {
    const at = (lit: number, gone = 0) => ({ lit, gone });
    expect(finishCues(at(0), at(1))).toEqual(["light"]);
    expect(finishCues(at(5), at(0, 0.1))).toEqual(["launch"]);
    expect(finishCues(at(0, 0.1), at(0, 0.4))).toEqual([]);
    // Scrolled back: nothing sounds as it is undone.
    for (const [a, b] of [[at(0, 0.4), at(0, 0.1)], [at(0, 0.1), at(3)], [at(3), at(1)], [at(2), at(2)]]) expect(finishCues(a, b)).toEqual([]);
  });

  it("the car's landing sounds once, and only on the way forward", () => {
    expect(landingCue({ t: 0.1, since: NaN }, { t: 0.101, since: 0.02 })).toEqual(["drop"]);
    expect(landingCue({ t: 0.101, since: 0.02 }, { t: 0.102, since: 0.04 })).toEqual([]);
    expect(landingCue({ t: 0.102, since: 1.49 }, { t: 0.102, since: NaN })).toEqual([]);
    expect(landingCue({ t: 0.12, since: NaN }, { t: 0.11, since: 1.4 })).toEqual([]);
  });

  it("the verdict sounds where the recording shows it", () => {
    const { desktop, result } = JSON.parse(readFileSync("public/sequences/pit/manifest.json", "utf8"));
    expect(screenFrame("pit-lane", VERDICT_LOCAL + 0.002, desktop)).toBe(result.scam.at);
    expect(screenFrame("pit-lane", VERDICT_LOCAL - 0.012, desktop)).toBeLessThan(result.scam.at);
    expect(cuesBetween(globalT(4, VERDICT_LOCAL - 0.01), globalT(4, VERDICT_LOCAL + 0.01), PROJECTS)).toEqual(["verdict"]);
  });
});
