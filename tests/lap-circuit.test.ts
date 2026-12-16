import { describe, expect, it } from "vitest";
import { circuit, CORNERS, PIT_LANE, TRACK_WIDTH } from "../src/lap/circuit";

const L = circuit.length;
const metres = (m: number) => m / L;
const heading = (u: number) => {
  const t = circuit.tangent(u);
  return Math.atan2(t[0], -t[2]);
};
const turned = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) * (180 / Math.PI);
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const samples = (n: number) => Array.from({ length: n }, (_, i) => i / n);

describe("the circuit", () => {
  it("closes on itself", () => {
    expect(dist(circuit.at(0, 0, 0), circuit.at(1 - 1e-6, 0, 0))).toBeLessThan(0.5);
  });

  it("is between 2.0 and 2.6 km long", () => {
    expect(L).toBeGreaterThanOrEqual(2000);
    expect(L).toBeLessThanOrEqual(2600);
  });

  it("starts on a main straight: under 3° of turning in its first 500 m", () => {
    const h0 = heading(0);
    for (let m = 0; m <= 500; m += 5) expect(turned(h0, heading(metres(m)))).toBeLessThan(3);
  });

  it("brakes hard into turn 1: a tight corner straight after the main straight", () => {
    const t1 = CORNERS[0];
    expect(t1.name).toBe("Turn 1");
    expect(t1.u).toBeGreaterThan(metres(500));
    expect(Math.abs(circuit.curvature(t1.u))).toBeGreaterThan(1 / 60);
  });

  it("has esses: three corners in a row that alternate direction, within 350 m", () => {
    const found = CORNERS.some((_, i) => {
      const run = CORNERS.slice(i, i + 3);
      if (run.length < 3) return false;
      const signs = run.map((r) => Math.sign(circuit.curvature(r.u)));
      return signs[0] !== signs[1] && signs[1] !== signs[2] && (run[2].u - run[0].u) * L < 350;
    });
    expect(found).toBe(true);
  });

  it("has a back straight over 400 m, apart from the main one", () => {
    let best = 0;
    let run = 0;
    const step = 2;
    for (let m = 600; m < L - 200; m += step) {
      run = turned(heading(metres(m)), heading(metres(m + step))) < 0.15 ? run + step : 0;
      best = Math.max(best, run);
    }
    expect(best).toBeGreaterThan(400);
  });

  it("ends with a corner onto the main straight", () => {
    const last = CORNERS[CORNERS.length - 1];
    expect((1 - last.u) * L).toBeLessThan(250);
  });

  it("never crosses or crowds itself, and leaves room for the pit lane", () => {
    const pts = samples(600).map((u) => ({ u, p: circuit.at(u, 0, 0) }));
    let closest = { d: Infinity, where: "" };
    for (const a of pts)
      for (const b of pts) {
        const apart = Math.min(Math.abs(a.u - b.u), 1 - Math.abs(a.u - b.u)) * L;
        const d = dist(a.p, b.p);
        if (apart > 120 && d < closest.d) closest = { d, where: `${Math.round(a.u * L)} m and ${Math.round(b.u * L)} m` };
      }
    expect(closest.d, closest.where).toBeGreaterThan(2 * TRACK_WIDTH);
    let pit = Infinity;
    for (let u = PIT_LANE.from; u <= PIT_LANE.to; u += metres(10)) {
      const p = circuit.at(u, PIT_LANE.side, 0);
      for (const b of pts) pit = Math.min(pit, dist(p, b.p));
    }
    expect(pit).toBeGreaterThan(18);
  });

  it("has a pit lane at least 350 m long between the back straight and the final corner", () => {
    const last = CORNERS[CORNERS.length - 1];
    expect((PIT_LANE.to - PIT_LANE.from) * L).toBeGreaterThanOrEqual(350);
    expect(PIT_LANE.from).toBeGreaterThan(0.5);
    expect(PIT_LANE.to).toBeLessThan(last.u);
    expect(PIT_LANE.side).toBeLessThan(-TRACK_WIDTH);
  });
});

describe("the racing line", () => {
  it("takes every corner on the inside at its apex, well off the centreline", () => {
    expect(CORNERS.length).toBeGreaterThanOrEqual(6);
    for (const c of CORNERS) {
      const k = circuit.curvature(c.u);
      expect(Math.sign(circuit.line(c.u)), c.name).toBe(Math.sign(k));
      expect(Math.abs(circuit.line(c.u)), c.name).toBeGreaterThanOrEqual(0.6 * (TRACK_WIDTH / 2 - 1));
    }
  });

  it("is on the outside, or the centreline, 30 m before each apex, except into esses", () => {
    for (const c of CORNERS.filter((c) => !c.esses)) {
      const k = Math.sign(circuit.curvature(c.u));
      expect(circuit.line(c.u - metres(30)) * k, c.name).toBeLessThanOrEqual(0.5);
    }
  });

  it("runs straight through esses: one crossing of the centreline from apex to apex", () => {
    const esses = CORNERS.map((c, i) => [CORNERS[(i + CORNERS.length - 1) % CORNERS.length], c] as const).filter(([, c]) => c.esses);
    expect(esses.length).toBeGreaterThanOrEqual(2);
    for (const [a, b] of esses) {
      let crossings = 0;
      for (let m = 0; m < (b.u - a.u) * L; m += 1)
        if (Math.sign(circuit.line(a.u + metres(m))) !== Math.sign(circuit.line(a.u + metres(m + 1)))) crossings++;
      expect(crossings, `${a.name} to ${b.name}`).toBe(1);
    }
  });

  it("stays on the asphalt, half a metre in from each edge", () => {
    for (const u of samples(2000)) expect(Math.abs(circuit.line(u))).toBeLessThanOrEqual(TRACK_WIDTH / 2 - 0.5);
  });

  it("moves smoothly: no more than 0.25 m sideways per metre travelled", () => {
    for (const u of samples(2000)) expect(Math.abs(circuit.line(u + metres(1)) - circuit.line(u))).toBeLessThan(0.25);
  });
});
