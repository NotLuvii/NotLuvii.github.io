import { type BufferAttribute, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { circuit } from "../src/lap/circuit";
import { KEYFRAMES } from "../src/lap/path";
import { BIN, buildTrace, LEAD, penBin, penU, SpeedTrace, traceHeight } from "../src/lap/world/trace";

describe("the speed trace's bins", () => {
  it("writes the speed into every bin the pen passes going forward", () => {
    const s = new SpeedTrace(100);
    s.reset(10);
    expect(s.advance(20, 180)).toEqual({ from: 10, to: 20 });
    for (let b = 10; b < 20; b++) expect(s.heights[b]).toBeCloseTo(traceHeight(180), 6);
    expect(s.heights[9]).toBe(0);
    expect(s.heights[20]).toBe(0);
    expect(s.head).toBe(20);
  });

  it("erases the bins it passes going back", () => {
    const s = new SpeedTrace(100);
    s.reset(10);
    s.advance(20, 180);
    expect(s.advance(15, 0)).toEqual({ from: 15, to: 20 });
    for (let b = 10; b < 15; b++) expect(s.heights[b]).toBeGreaterThan(0);
    for (let b = 15; b < 20; b++) expect(s.heights[b]).toBe(0);
    expect(s.head).toBe(15);
  });

  it("changes nothing while the pen stands still", () => {
    const s = new SpeedTrace(100);
    s.reset(10);
    s.advance(20, 180);
    expect(s.advance(20, 300)).toBeNull();
  });

  it("keeps the pen inside the trace", () => {
    const s = new SpeedTrace(100);
    s.reset(-5);
    expect(s.head).toBe(0);
    s.advance(140, 100);
    expect(s.head).toBe(100);
  });

  it("clamps speeds to 0–360 km/h, and reads a missing speed as 0", () => {
    const s = new SpeedTrace(100);
    s.reset(0);
    s.advance(1, 900);
    s.advance(2, Number.NaN);
    s.advance(3, -50);
    expect(s.heights[0]).toBeCloseTo(traceHeight(360), 6);
    expect(s.heights[1]).toBeCloseTo(traceHeight(0), 6);
    expect(s.heights[2]).toBeCloseTo(traceHeight(0), 6);
    expect(traceHeight(0)).toBeGreaterThan(0);
    expect(traceHeight(360)).toBeGreaterThan(traceHeight(180));
  });

  it("empties on a reset, with the pen where it was put", () => {
    const s = new SpeedTrace(100);
    s.reset(10);
    s.advance(60, 200);
    s.reset(30);
    expect(s.heights.every((h) => h === 0)).toBe(true);
    expect(s.head).toBe(30);
  });
});

describe("the speed trace's pen", () => {
  it("only ever moves forward along the lap as the reader scrolls on", () => {
    let last = -Infinity;
    for (let i = 0; i <= 2000; i++) {
      const u = penU(i / 2000);
      expect(u).toBeGreaterThanOrEqual(last);
      last = u;
    }
    expect(penU(0)).toBeLessThanOrEqual(0.02);
    expect(penU(1)).toBeGreaterThanOrEqual(0.97);
  });

  it("follows the camera's own lap position, the lead ahead of it", () => {
    for (const k of KEYFRAMES) expect(penU(k.at)).toBeCloseTo(k.u!, 9);
    const bin0 = Math.floor((penU(0) * circuit.length + LEAD) / BIN);
    expect(penBin(0)).toBe(0);
    expect(penBin(0.5)).toBe(Math.floor((penU(0.5) * circuit.length + LEAD) / BIN) - bin0);
  });
});

describe("the speed trace", () => {
  it("lies over the racing line, from where the pen starts to where it ends", () => {
    const trace = buildTrace();
    const strip = trace.mesh.getObjectByName("speed-trace")!;
    const g = (strip as THREE_Mesh).geometry;
    const pos = g.getAttribute("position");
    const bins = pos.count / 2;
    expect(bins).toBe(penBin(1) + 1);
    const bin0 = Math.floor((penU(0) * circuit.length + LEAD) / BIN);
    for (const i of [0, Math.floor(bins / 2), bins - 1]) {
      const u = ((bin0 + i) * BIN) / circuit.length;
      const want = new Vector3(...circuit.at(u, circuit.line(u), 0));
      expect(new Vector3().fromBufferAttribute(pos, 2 * i).distanceTo(want)).toBeLessThan(0.01);
      expect(new Vector3().fromBufferAttribute(pos, 2 * i + 1).distanceTo(want)).toBeLessThan(0.01);
    }
  });

  it("uploads only the bins that changed", () => {
    const trace = buildTrace();
    trace.reset(0);
    const strip = trace.mesh.getObjectByName("speed-trace") as THREE_Mesh;
    const heights = strip.geometry.getAttribute("aHeight") as BufferAttribute;
    heights.clearUpdateRanges();
    const t = KEYFRAMES.find((k) => penBin(k.at) >= 30)!.at;
    const moved = penBin(t);
    trace.update(t, 200);
    const uploaded = heights.updateRanges.reduce((a, r) => a + r.count, 0);
    expect(uploaded).toBeGreaterThan(0);
    expect(uploaded).toBeLessThanOrEqual((moved + 1) * 2);
    expect(trace.state()).toMatchObject({ head: moved, drawn: moved });
  });

  it("counts what it has drawn, and empties when the reader goes back to the start", () => {
    const trace = buildTrace();
    trace.reset(0);
    trace.update(0.3, 150);
    expect(trace.state().drawn).toBeGreaterThan(0);
    trace.update(0, 150);
    expect(trace.state()).toEqual({ head: 0, drawn: 0, pen: 0 });
  });
});

type THREE_Mesh = import("three").Mesh;
