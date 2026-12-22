import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, globalT } from "../src/lap/chapters";
import { passageAt } from "../src/lap/look/passage";
import { canvasSize, coverRect, frameAt, READING, type ToolStop } from "../src/lap/screens";
import { rowSize, rowsLit, towerRows } from "../src/lap/set/tower";

const resume = JSON.parse(readFileSync("public/sequences/resume/manifest.json", "utf8")) as { result: { matched: string[]; missing: string[] } };

const stops = lap.stops.map((s) => s.id);

describe("the screens", () => {
  it("plays each recording across its reading window, first frame to last", () => {
    const w = READING["scam-detection"];
    expect(frameAt(w[0], w, 74)).toBe(0);
    expect(frameAt(w[1], w, 74)).toBe(73);
    expect(frameAt(0, w, 74)).toBe(0);
    expect(frameAt(1, w, 74)).toBe(73);
    for (let l = 0; l < 1; l += 0.01) expect(frameAt(l + 0.01, w, 74)).toBeGreaterThanOrEqual(frameAt(l, w, 74));
  });

  it("every recording starts once the light has cleared, and is done before the next light, or the next project", () => {
    for (const [stop, [from, to]] of Object.entries(READING) as [ToolStop, [number, number]][]) {
      const i = stops.indexOf(stop);
      expect(passageAt(globalT(i, from)).flood, stop).toBeLessThan(0.5);
      expect(passageAt(globalT(i, to)).flood, stop).toBe(0);
      expect(from, stop).toBeLessThan(to);
    }
    expect(READING["pit-lane"][1]).toBeLessThan(1.5 / BEATS["pit-lane"]);
  });

  it("fills a 16:9 face with a 16:10 view, without stretching, inside the frame", () => {
    const r = coverRect([1600, 1000], [400, 75, 1200, 750], 16 / 9);
    expect(r[2] / r[3]).toBeCloseTo(16 / 9, 3);
    expect(r[0]).toBeGreaterThanOrEqual(0);
    expect(r[1]).toBeGreaterThanOrEqual(0);
    expect(r[0] + r[2]).toBeLessThanOrEqual(1600);
    expect(r[1] + r[3]).toBeLessThanOrEqual(1000);
  });

  it("keeps the view's middle, and fills from the whole frame without a view", () => {
    const r = coverRect([1600, 1000], [400, 300, 400, 300], 16 / 9);
    expect(r[0] + r[2] / 2).toBeCloseTo(600, 6);
    expect(r[1] + r[3] / 2).toBeCloseTo(450, 6);
    const whole = coverRect([1600, 1000], null, 16 / 9);
    expect(whole[2]).toBe(1600);
    expect(whole[3]).toBeCloseTo(900, 6);
    expect(whole[1]).toBeCloseTo(50, 6);
    // A view near the frame's edge is moved inside it, never cut.
    const edge = coverRect([1600, 1000], [1300, 800, 300, 200], 16 / 9);
    expect(edge[0] + edge[2]).toBeLessThanOrEqual(1600 + 1e-9);
    expect(edge[1] + edge[3]).toBeLessThanOrEqual(1000 + 1e-9);
  });

  it("sizes the canvases by tier", () => {
    expect(canvasSize("scam-detection", "low")).toEqual([512, 320]);
    expect(canvasSize("resume-analyzer", "med")).toEqual([1024, 640]);
    expect(canvasSize("vehicle-counter", "min")).toEqual([512, 288]);
    expect(canvasSize("pit-lane", "high")).toEqual([1024, 576]);
  });
});

describe("the timing tower", () => {
  it("lists the shared skills, then the missing ones, as the recording found them", () => {
    const rows = towerRows(resume.result);
    expect(rows.map((r) => r.skill)).toEqual([...resume.result.matched, ...resume.result.missing]);
    expect(rows.filter((r) => r.shared)).toHaveLength(6);
    expect(rows.filter((r) => r.shared).map((r) => r.skill)).toEqual(resume.result.matched);
    expect(rows).toHaveLength(10); // one per tower-row mesh
  });

  it("lights the rows top down through the reading window, and unlights them going back", () => {
    const w = READING["resume-analyzer"];
    expect(rowsLit(w[0] - 0.01, w, 10)).toBe(0);
    expect(rowsLit(w[0], w, 10)).toBe(0);
    expect(rowsLit(w[1], w, 10)).toBe(10);
    expect(rowsLit(1, w, 10)).toBe(10);
    expect(rowsLit((w[0] + w[1]) / 2, w, 10)).toBe(5);
    for (let l = 0; l < 1; l += 0.01) expect(rowsLit(l + 0.01, w, 10)).toBeGreaterThanOrEqual(rowsLit(l, w, 10));
  });

  it("sizes each row's canvas to the row's face, so its words aren't stretched", () => {
    for (const tier of ["low", "med"] as const) expect(rowSize(tier)[0] / rowSize(tier)[1], tier).toBeCloseTo(0.92 / 0.225, 1);
    expect(rowSize("low")[0]).toBe(256);
    expect(rowSize("high")[0]).toBe(512);
  });
});
