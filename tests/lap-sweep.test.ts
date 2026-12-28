import { describe, expect, it } from "vitest";
import { SWEEP } from "../src/lap/set/car";

/** The shader's own sum, worked out here: how much light the sweep adds to a point `across` the world. */
const swept = new Function(
  "scan",
  "vAcross",
  `const exp = Math.exp, max = Math.max, step = (e, x) => (x < e ? 0 : 1), uScan = { x: scan[0], y: scan[1] }, uHue = 1;
   let totalEmissiveRadiance = 0;
   ${SWEEP.replace("float past", "const past")}
   return totalEmissiveRadiance;`
) as (scan: [number, number], across: number) => number;

describe("the sheet of light that sweeps over the car", () => {
  it("is brightest at its edge, with a glow behind it and nothing ahead", () => {
    expect(swept([0, 1], 0)).toBeGreaterThan(2.5);
    expect(swept([0, 1], -0.1)).toBeGreaterThan(0.05);
    expect(swept([0, 1], 0.1)).toBeLessThan(1e-6);
  });

  // At the rim of a triangle a point can be read far outside it. Nothing times infinity is no number, and the bloom
  // makes a white ball of a single such pixel.
  it("is a number however far off a point is read, on or off", () => {
    for (const power of [0, 1]) for (const far of [-1e6, -1000, -200, -13, 13, 200, 1000, 1e6]) expect(swept([0, power], far), `${far}`).toBeGreaterThanOrEqual(0);
  });
});
