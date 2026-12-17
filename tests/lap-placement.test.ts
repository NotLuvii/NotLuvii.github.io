import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { globalT } from "../src/lap/chapters";
import { circuit } from "../src/lap/circuit";
import type { Vec3 } from "../src/lap/keyframes";
import { LANDMARKS, type Landmark } from "../src/lap/landmarks";
import { KEYFRAMES, PATH } from "../src/lap/path";
import { COVER, coverSpot, place, PROPS } from "../src/lap/world/placement";

const stopIndex = (id: string) => lap.stops.findIndex((s) => s.id === id);
/** Where the camera is when the reader is reading about a landmark: the middle of its chapter, or for a
    garage, between the two keyframes that hold the camera square on to it. */
function readingCamera(l: Landmark): Vec3 {
  if (l.kind === "garage") {
    const [x, , z] = circuit.at(l.u, l.side, 0);
    const slot = KEYFRAMES.filter((k) => Math.hypot(k.look[0] - x, k.look[2] - z) < 5);
    expect(slot).toHaveLength(2);
    const mid = (i: number) => (slot[0].pos[i] + slot[1].pos[i]) / 2;
    return [mid(0), mid(1), mid(2)];
  }
  return PATH(globalT(stopIndex(l.stop), 0.5)).pos;
}
/** The direction a prop's front faces once placed: its local -z turned by yaw. */
const front = (yaw: number) => [-Math.sin(yaw), -Math.cos(yaw)];
const angle = (a: number[], b: number[]) => {
  const dot = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]));
  return (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
};
const specFor = (l: Landmark) => PROPS.find((p) => p.kinds.includes(l.kind));

describe("where the props go", () => {
  it("has a prop for every landmark, standing on the ground where its box was", () => {
    for (const l of LANDMARKS) {
      const spec = specFor(l);
      expect(spec, l.kind).toBeDefined();
      const { position } = place(l, spec!.align);
      const [x, , z] = circuit.at(l.u, l.side, 0);
      expect(position[0]).toBeCloseTo(x, 6);
      expect(position[1]).toBe(0);
      expect(position[2]).toBeCloseTo(z, 6);
    }
  });

  it("turns each prop the reader reads to face the camera at that moment", () => {
    const readers = LANDMARKS.filter((l) => specFor(l)!.align === "reader");
    expect(readers.map((l) => l.kind).sort()).toEqual(["garage", "garage", "garage", "garage", "garage", "garage", "garage", "paddock", "screen", "screen", "tower"]);
    for (const l of readers) {
      const { position, yaw } = place(l, "reader");
      const cam = readingCamera(l);
      expect(angle(front(yaw), [cam[0] - position[0], cam[2] - position[2]]), `${l.kind} ${l.label}`).toBeLessThan(2);
    }
  });

  it("lays the gantries and the bridge across the track", () => {
    for (const l of LANDMARKS.filter((l) => specFor(l)!.align === "track")) {
      const { yaw } = place(l, "track");
      const t = circuit.tangent(l.u);
      expect(angle([Math.sin(yaw), Math.cos(yaw)], [t[0], t[2]]), l.kind).toBeLessThan(1);
    }
    expect(LANDMARKS.filter((l) => specFor(l)!.align === "track").map((l) => l.kind).sort()).toEqual(["bridge", "finish", "gantry"]);
  });

  it("parks the covered car 12 m in front of the paddock, side on to the paddock's camera", () => {
    const paddock = LANDMARKS.find((l) => l.kind === "paddock")!;
    const p = place(paddock, "reader");
    const { position, yaw } = coverSpot();
    // The paddock is 30 m deep: its front is 15 m from its middle.
    const ahead = [position[0] - p.position[0], position[2] - p.position[2]];
    expect(Math.hypot(ahead[0], ahead[1])).toBeCloseTo(15 + 12, 6);
    expect(angle(ahead, front(p.yaw))).toBeLessThan(0.01);
    expect(position[1]).toBe(0);
    const cam = readingCamera(paddock);
    expect(angle(front(yaw), [cam[0] - position[0], cam[2] - position[2]])).toBeLessThan(2);
    expect(COVER.file).toBe("car-cover.glb");
  });
});
