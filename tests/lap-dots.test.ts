import { type Mesh, type Points, type ShaderMaterial, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { lap } from "../src/content";
import type { StopId } from "../src/lap/chapters";
import { buildGate, buildSet, CCTV } from "../src/lap/set/build";
import { buildDots, inked, startLamps } from "../src/lap/set/dots";
import { ROW, ROWS, rowSize } from "../src/lap/set/tower";

/* What used to be modelled in plain shapes, in particles: the start lights, the gates, the timing tower's rows. */

vi.stubGlobal("document", { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }) }) });

const ids = lap.stops.map((s) => s.id) as StopId[];

describe("what stands on the sets", () => {
  it("is particles, light and flat pictures: nothing is modelled in code", () => {
    // The recordings' screens, what is drawn in light on the car, and the box the vehicle counter puts round it.
    const known = /^(screen:|drawing:)/;
    for (const id of ids)
      buildSet(id).group.traverse((o) => {
        if ((o as Mesh).isMesh && o.parent?.name !== "mark") expect(o.name, id).toMatch(known);
      });
    buildGate().group.traverse((o) => expect((o as Mesh).isMesh ?? false).toBe(false));
  });

  it("the pole the camera hangs on goes past it, in particles", () => {
    const points = buildSet("vehicle-counter").group.getObjectByName("dots:pole") as Points;
    const p = points.geometry.getAttribute("position");
    const ys: number[] = [];
    for (let i = 0; i < p.count; i++) {
      ys.push(p.getY(i));
      expect(Math.hypot(p.getX(i) - CCTV.foot[0], p.getZ(i) - CCTV.foot[2])).toBeLessThanOrEqual(CCTV.pole + 1e-6);
    }
    expect(Math.min(...ys)).toBeLessThan(CCTV.at[1]);
    expect(Math.max(...ys)).toBeGreaterThan(CCTV.at[1] + 1);
  });
});

describe("the start lights", () => {
  it("are five lamps' worth of particles, each its own group, the first at the driver's left", () => {
    for (const light of [false, true]) {
      const dots = startLamps(0.78, 5.2, 0.6, light);
      const at = Array.from({ length: 5 }, (_, i) => dots.filter((d) => d.group === i));
      const middles = at.map((g) => g.reduce((s, d) => s + d.at[0], 0) / g.length);
      // The driver looks along +z, so their left is at +x.
      middles.slice(1).forEach((m, i) => expect(m).toBeCloseTo(middles[i] - 0.78, 5));
      for (const g of at) expect(g.length).toBe(at[0].length);
      expect(dots.length).toBeLessThan(light ? 1600 : 4000);
    }
  });

  it("light at once while time stands still, and quickly when it runs", () => {
    const d = buildDots("x", startLamps(0.78, 5.2, 0.6, true));
    d.light((i) => (i < 2 ? 1 : 0), undefined);
    expect(d.lit.slice(0, 5)).toEqual([1, 1, 0, 0, 0]);
    d.light(() => 1, 0.016);
    expect(d.lit[4]).toBeGreaterThan(0.1);
    expect(d.lit[4]).toBeLessThan(1);
    for (let i = 0; i < 20; i++) d.light(() => 1, 0.016);
    expect(d.lit[4]).toBeGreaterThan(0.95);
  });
});

describe("lettering in particles", () => {
  it("that is read has its own distance, so the lens keeps it sharp; other light has none", () => {
    expect((buildDots("a", [], { read: true }).points.material as ShaderMaterial).depthWrite).toBe(true);
    expect((buildDots("b", []).points.material as ShaderMaterial).depthWrite).toBe(false);
  });

  it("has a dot for each inked pixel, in its colour, the right way up", () => {
    // Two pixels wide and high: only the top right one is inked, half strong, in red.
    const data = new Uint8ClampedArray(16);
    data.set([255, 0, 0, 128], 4);
    const [dot, ...more] = inked({ data, width: 2, height: 2 }, 0.1);
    expect(more).toEqual([]);
    expect(new Vector3(...dot.at).distanceTo(new Vector3(0.05, 0.05, 0))).toBeLessThan(1e-9);
    expect(dot.tint[0]).toBeCloseTo(0.5, 1);
    expect(dot.tint[1]).toBe(0);
  });

  it("the tower's rows are as many dots wide as their shape asks", () => {
    for (const tier of ["low", "high"] as const) expect(rowSize(tier)[0] / rowSize(tier)[1], tier).toBeCloseTo(ROW[0] / ROW[1], 1);
    expect(ROWS).toBe(8);
  });
});
