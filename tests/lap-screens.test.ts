import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, globalT } from "../src/lap/chapters";
import { passageAt } from "../src/lap/look/passage";
import { canvasSize, coverRect, frameAt, PIT_READ, READING, screenFrame, type ToolStop } from "../src/lap/screens";
import { ROW, ROWS, rowSize, rowsLit, towerRows } from "../src/lap/set/tower";

const read = (name: string) => JSON.parse(readFileSync(`public/sequences/${name}/manifest.json`, "utf8"));
const delta = read("delta").result;

const stops = lap.stops.map((s) => s.id);

describe("the screens", () => {
  it("plays each recording across its reading window, first frame to last", () => {
    const w = READING["f1-simulator"];
    expect(frameAt(w[0], w, 96)).toBe(0);
    expect(frameAt(w[1], w, 96)).toBe(95);
    expect(frameAt(0, w, 96)).toBe(0);
    expect(frameAt(1, w, 96)).toBe(95);
    for (let l = 0; l < 1; l += 0.01) expect(frameAt(l + 0.01, w, 96)).toBeGreaterThanOrEqual(frameAt(l, w, 96));
  });

  it("every recording starts once the car has stopped, and is done before it leaves", () => {
    const n = BEATS["pit-lane"];
    const all = [...Object.entries(READING), ["pit-lane", [PIT_READ[0] / n, (n - 1 + PIT_READ[1]) / n]]] as [ToolStop, [number, number]][];
    for (const [stop, [from, to]] of all) {
      const i = stops.indexOf(stop);
      expect(passageAt(globalT(i, from)).flood, stop).toBeLessThan(0.5);
      expect(passageAt(globalT(i, to)).flood, stop).toBe(0);
      expect(from, stop).toBeLessThan(to);
    }
  });

  it("the pit lane's screen plays each project's own moment during its panel, and never another's", () => {
    const form = read("pit").desktop;
    const n = BEATS["pit-lane"];
    for (let k = 0; k < n; k++) {
      const [a, b] = form.moments[k];
      expect(screenFrame("pit-lane", (k + PIT_READ[0]) / n, form)).toBe(a);
      expect(screenFrame("pit-lane", (k + PIT_READ[1]) / n, form)).toBe(b - 1);
      for (let x = 0; x < 1; x += 0.05) {
        const f = screenFrame("pit-lane", (k + x + 1e-9) / n, form);
        expect(f >= a && f < b, `${k} at ${x}: ${f}`).toBe(true);
      }
    }
    expect(screenFrame("pit-lane", 1, form)).toBe(form.frames - 1);
    const f1 = read("f1").desktop;
    expect(screenFrame("f1-simulator", 0.4, f1)).toBe(frameAt(0.4, READING["f1-simulator"], f1.frames));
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
    expect(canvasSize("f1-simulator", "low")).toEqual([512, 320]);
    expect(canvasSize("lap-delta", "med")).toEqual([1024, 640]);
    expect(canvasSize("vehicle-counter", "min")).toEqual([512, 288]);
    expect(canvasSize("pit-lane", "high")).toEqual([1024, 640]);
  });
});

describe("the timing tower", () => {
  it("lists the lap's parts in order, each with who gains there and how much, as the recording found them", () => {
    const rows = towerRows(delta);
    expect(rows).toHaveLength(ROWS);
    expect(rows.map((r) => r.name)).toEqual(delta.rows.map((r: { name: string }) => r.name));
    expect(rows[0]).toEqual({ name: "Turns 1 to 4", says: "RUS 0.12 s", color: delta.colours[1] });
    expect(rows[3]).toEqual({ name: "Turn 12", says: "HAM 0.07 s", color: delta.colours[0] });
    expect(rows[1]).toEqual({ name: "Turns 5 to 9", says: lap.tower.close, color: undefined });
  });

  it("lights the rows top down through the reading window, and unlights them going back", () => {
    const w = READING["lap-delta"];
    expect(rowsLit(w[0] - 0.01, w, 10)).toBe(0);
    expect(rowsLit(w[0], w, 10)).toBe(0);
    expect(rowsLit(w[1], w, 10)).toBe(10);
    expect(rowsLit(1, w, 10)).toBe(10);
    expect(rowsLit((w[0] + w[1]) / 2, w, 10)).toBe(5);
    for (let l = 0; l < 1; l += 0.01) expect(rowsLit(l + 0.01, w, 10)).toBeGreaterThanOrEqual(rowsLit(l, w, 10));
  });

  it("sizes each row's canvas to the row's face, so its words aren't stretched", () => {
    for (const tier of ["low", "med"] as const) expect(rowSize(tier)[0] / rowSize(tier)[1], tier).toBeCloseTo(ROW[0] / ROW[1], 1);
    expect(rowSize("low")[0]).toBe(256);
    expect(rowSize("high")[0]).toBe(512);
  });
});
