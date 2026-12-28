import { beforeAll, describe, expect, it } from "vitest";
import { type Body, readBody, trace } from "../tools/bodylines.mjs";
import { BODYLINES, type BodyLine } from "../src/lap/set/bodylines";
import { buildFlow, FLOW_LINES, LINES, wayOf } from "../src/lap/set/flow";
import type { Vec3 } from "../src/lap/keyframes";

const names = Object.keys(BODYLINES) as BodyLine[];
const minus = (a: Vec3, b: Vec3) => a.map((v, i) => v - b[i]);
const bend = (a: Vec3, b: Vec3, c: Vec3) => {
  const [p, q] = [minus(b, a), minus(c, b)];
  const dot = p.reduce((s, v, i) => s + v * q[i], 0) / (Math.hypot(...p) * Math.hypot(...q));
  return (Math.acos(Math.min(1, dot)) * 180) / Math.PI;
};

describe("the light along the car's bodywork", () => {
  let body: Body;
  beforeAll(async () => {
    body = await readBody("public/models/car.glb");
  });

  it("is traced off the model the site shows", () => {
    const traced = trace(body);
    for (const name of names) BODYLINES[name].forEach((p, i) => p.forEach((v, a) => expect(v, `${name} ${i}`).toBeCloseTo(traced[name][i][a], 2)));
  });
  it("holds to the car's surface, nose to tail", () => {
    for (const name of names) {
      // Off the body only across its gaps: the inlet, and where a wing's foot stands on it.
      const off = BODYLINES[name].map(([x, y, z]) => Math.min(Math.abs(body.top(x, z) - y), Math.abs(body.side(y, z) - x)));
      expect(off.filter((d) => d < 0.05).length / off.length, name).toBeGreaterThan(0.8);
    }
    const all = names.flatMap((n) => BODYLINES[n].map((p) => p[2]));
    expect(Math.max(...all)).toBeGreaterThan(2);
    expect(Math.min(...all)).toBeLessThan(-1.8);
  });
  it("flows: every line goes back along the car, with no kink in it", () => {
    for (const name of FLOW_LINES)
      for (const strand of name === "crown" ? [0] : [0, 1, 2]) {
        const way = wayOf(name, strand);
        for (let i = 2; i < way.length; i++) {
          expect(way[i][2], `${name} ${strand} ${i}`).toBeLessThan(way[i - 1][2]);
          expect(bend(way[i - 2], way[i - 1], way[i]), `${name} ${strand} at z ${way[i - 1][2]}`).toBeLessThan(20);
          expect(way[i][1]).toBeGreaterThan(0.03);
        }
      }
  });
  it("goes out where a set has none of it", () => {
    const flow = buildFlow();
    const o = { color: [1, 0, 0] as Vec3, time: 0, run: 0, tail: 4, lit: new Float32Array(LINES).fill(1), wind: [0, 0, 1] as Vec3 };
    flow.set({ ...o, look: [1, 1, 1, 1], power: 1 });
    expect(flow.mesh.visible).toBe(true);
    flow.set({ ...o, look: [0, 0, 0, 0], power: 1 });
    expect(flow.mesh.visible).toBe(false);
    flow.set({ ...o, look: [1, 1, 1, 1], power: 0 });
    expect(flow.mesh.visible).toBe(false);
  });
});
