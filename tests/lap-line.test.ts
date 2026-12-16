import { AdditiveBlending, ShaderMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { chapterStart, globalT } from "../src/lap/chapters";
import { circuit } from "../src/lap/circuit";
import { LANDMARKS } from "../src/lap/landmarks";
import { buildLine, LINE_HDR, pulse, setPulse } from "../src/lap/world/line";

const TOOLS = [1, 2, 3];
const toolLandmark = (i: number) => LANDMARKS.find((l) => l.stop === lap.stops[i].id)!;

describe("the racing line's pulse", () => {
  it("is dark away from every tool's reading moment", () => {
    for (const t of [0, chapterStart(1), chapterStart(2), chapterStart(3), chapterStart(4), 1]) expect(pulse(t).strength, `t ${t}`).toBe(0);
  });

  it("peaks at each tool's reading moment, halfway through its chapter", () => {
    for (const i of TOOLS) expect(pulse(globalT(i, 0.5)).strength).toBeCloseTo(1, 9);
  });

  it("passes the tool's landmark at that moment", () => {
    for (const i of TOOLS) expect(pulse(globalT(i, 0.5)).u).toBeCloseTo(toolLandmark(i).u, 9);
  });

  it("runs forward along the lap as the reader scrolls through it", () => {
    for (const i of TOOLS) {
      const m = globalT(i, 0.5);
      const w = 0.6 / 26;
      const us = Array.from({ length: 20 }, (_, k) => pulse(m - w + ((k + 0.5) / 20) * 2 * w));
      for (let k = 1; k < us.length; k++) expect(us[k].u).toBeGreaterThan(us[k - 1].u);
      for (const p of us) expect(p.strength).toBeGreaterThan(0);
    }
  });
});

describe("the racing line", () => {
  const line = buildLine();
  const mat = line.material as ShaderMaterial;

  it("is one additive mesh in the signal colour, drawn over the asphalt", () => {
    expect(line.name).toBe("racing-line");
    expect(mat).toBeInstanceOf(ShaderMaterial);
    expect(mat.blending).toBe(AdditiveBlending);
    expect(mat.depthWrite).toBe(false);
    // Brighter than white, so it blooms; the same colour.
    expect(LINE_HDR).toBeGreaterThanOrEqual(2);
    expect(mat.uniforms.uColor.value.clone().multiplyScalar(1 / LINE_HDR).getHex()).toBe(0xd4ff3a);
  });

  it("lies on the racing line, 1.8 m wide, just above the road", () => {
    const pos = line.geometry.getAttribute("position");
    const aU = line.geometry.getAttribute("aU");
    const pairs = pos.count / 2;
    for (let k = 0; k < 50; k++) {
      const i = Math.floor((k / 50) * pairs);
      const left = new Vector3().fromBufferAttribute(pos, 2 * i);
      const right = new Vector3().fromBufferAttribute(pos, 2 * i + 1);
      const u = aU.getX(2 * i);
      const want = new Vector3(...circuit.at(u, circuit.line(u), 0.04));
      expect(left.clone().add(right).multiplyScalar(0.5).distanceTo(want)).toBeLessThan(0.01);
      expect(left.distanceTo(right)).toBeCloseTo(1.8, 3);
    }
  });

  it("carries each vertex's lap position and its place across the line", () => {
    const across = line.geometry.getAttribute("aAcross");
    expect(across.getX(0)).toBe(-1);
    expect(across.getX(1)).toBe(1);
  });

  it("takes the pulse from the scroll, so it moves only when the reader does", () => {
    const m = globalT(2, 0.5);
    setPulse(line, m);
    expect(mat.uniforms.uPulse.value).toBeCloseTo(1, 9);
    expect(mat.uniforms.uPulseU.value).toBeCloseTo(toolLandmark(2).u, 9);
    setPulse(line, 0);
    expect(mat.uniforms.uPulse.value).toBe(0);
  });
});
