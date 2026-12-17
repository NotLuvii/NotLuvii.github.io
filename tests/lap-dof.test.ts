import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { globalT } from "../src/lap/chapters";
import { circuit } from "../src/lap/circuit";
import { LANDMARKS } from "../src/lap/landmarks";
import { cocAt, DOF, SHARP } from "../src/lap/look/dof";
import { PATH } from "../src/lap/path";

describe("the depth of field's circle of confusion", () => {
  it("is nothing at the focus, grows behind it up to the far limit, and in front of it down to −1", () => {
    expect(cocAt(40, 40)).toBe(0);
    expect(cocAt(80, 40)).toBeCloseTo(0.5 * DOF.far, 9);
    expect(cocAt(1e9, 40)).toBeCloseTo(DOF.far, 6);
    expect(cocAt(20, 40)).toBeCloseTo(-DOF.near, 9);
    expect(cocAt(0.5, 40)).toBe(-1);
  });

  for (const [i, { id }] of lap.stops.entries())
    it(`draws ${id}'s landmark wholly sharp at its reading moment`, () => {
      const pose = PATH(globalT(i, 0.5));
      // The chapter's landmark nearest the middle of the view (the pit lane has one per garage).
      const view = pose.look.map((v, j) => v - pose.pos[j]);
      const angle = (p: readonly number[]) => {
        const d = p.map((v, j) => v - pose.pos[j]);
        return Math.acos((d[0] * view[0] + d[1] * view[1] + d[2] * view[2]) / (Math.hypot(...d) * Math.hypot(...view)));
      };
      const centres = LANDMARKS.filter((l) => l.stop === id).map((l) => circuit.at(l.u, l.side, l.height + l.size[1] / 2));
      const centre = centres.sort((a, b) => angle(a) - angle(b))[0];
      const z = Math.hypot(...centre.map((v, j) => v - pose.pos[j]));
      expect(Math.abs(cocAt(z, pose.focus)), `landmark ${z.toFixed(1)} m, focus ${pose.focus.toFixed(1)} m`).toBeLessThan(SHARP);
    });
});
