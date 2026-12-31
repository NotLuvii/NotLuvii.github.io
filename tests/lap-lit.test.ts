import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { beforeAll, describe, expect, it } from "vitest";
import { guessLight, LIT_STEPS, openSide, SIDES, sidesOf, turnedSides } from "../src/lap/set/lit";
import { LOOKS } from "../src/lap/set/sets";

/* The light baked into the car (art/car.py, src/lap/set/lit.ts). */

type Point = { at: number[]; n: number[]; sides: number[] };
const files: Record<string, Record<string, Point[]>> = {};
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  for (const file of ["car", "car-light"]) {
    const doc = await io.read(`public/models/${file}.glb`);
    const parts: Record<string, Point[]> = (files[file] = {});
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const m = node.getWorldMatrix();
      for (const p of mesh.listPrimitives()) {
        const [pos, nor, a, b] = ["POSITION", "NORMAL", "_LIT_A", "_LIT_B"].map((s) => p.getAttribute(s)!);
        if (!a || !b) continue;
        parts[mesh.getName()] = Array.from({ length: pos.getCount() }, (_, i) => {
          const [x, y, z] = pos.getElement(i, [0, 0, 0]);
          const sides = [...a.getElement(i, [0, 0, 0, 0]).slice(0, 3), ...b.getElement(i, [0, 0, 0, 0]).slice(0, 3)].map((v) => (v / LIT_STEPS) ** 2);
          return { at: [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]), n: nor.getElement(i, [0, 0, 0]), sides };
        });
      }
    }
  }
}, 60_000);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

describe("the light baked into the car", () => {
  it("is in both models, on all the painted bodywork", () => {
    for (const parts of Object.values(files)) {
      const names = Object.keys(parts).map((n) => n.split(".")[0]);
      for (const n of ["cover:paint", "nose:paint", "tub:paint", "pod-left:paint", "pod-right:paint", "front-wing:paint", "rear-wing:paint", "floor:paint", "suspension:paint"]) expect(names).toContain(n);
    }
  });

  it("comes from the side a surface faces: the top of the bodywork from over it, a flank from its own side", () => {
    for (const parts of Object.values(files)) {
      const up = parts["nose:paint"].concat(parts["tub:paint"]).filter((p) => p.n[1] > 0.9);
      expect(up.length).toBeGreaterThan(30);
      expect(mean(up.map((p) => p.sides[2]))).toBeGreaterThan(0.4);
      expect(mean(up.map((p) => p.sides[3]))).toBeLessThan(0.08);
      const left = parts["pod-left:paint"].filter((p) => p.n[0] > 0.9);
      expect(mean(left.map((p) => p.sides[0]))).toBeGreaterThan(4 * mean(left.map((p) => p.sides[1])));
      const right = parts["pod-right:paint"].filter((p) => p.n[0] < -0.9);
      expect(mean(right.map((p) => p.sides[1]))).toBeGreaterThan(4 * mean(right.map((p) => p.sides[0])));
    }
  });

  it("is held back by what stands in its way: a point in a corner of the bodywork gets far less than one on the nose", () => {
    for (const parts of Object.values(files)) {
      const sky = (p: Point) => p.sides.reduce((a, b) => a + b, 0);
      const pod = parts["pod-left:paint"].map(sky).sort((a, b) => a - b);
      const nose = mean(parts["nose:paint"].map(sky));
      expect(nose).toBeGreaterThan(0.6);
      expect(pod[Math.floor(pod.length / 10)]).toBeLessThan(nose / 3);
    }
  });
  it("is worked out for the other parts from the way they face and the sky they see, as the model has it", () => {
    const [a, b] = guessLight([0, 1, 0], 1);
    expect((a[2] / LIT_STEPS) ** 2).toBeCloseTo(openSide(1), 1);
    expect(b[0]).toBe(0);
    expect(a[0]).toBe(a[1]);
    expect(guessLight([0, 1, 0], 0)).toEqual([[0, 0, 0, 0], [0, 0, 0, 0]]);
  });
});

describe("what a room gives off", () => {
  it("comes to a whole sky, from all six sides together, whichever way a surface faces", () => {
    for (const n of [[0, 1, 0], [0.6, 0.8, 0], [0.577, 0.577, 0.577]]) {
      const all = SIDES.reduce((sum, s) => sum + openSide(s[0] * n[0] + s[1] * n[1] + s[2] * n[2]), 0);
      expect(all, String(n)).toBeGreaterThan(0.93);
      expect(all, String(n)).toBeLessThan(1.07);
    }
  });
  it("is each strip's light, on the side it hangs", () => {
    const sides = sidesOf({ wall: [0, 0, 0], strips: [{ at: [0, 6, 0], size: [4, 0.05, 4], color: [1, 2, 3] }] });
    expect(sides[2][0]).toBeGreaterThan(0.05);
    expect(sides[2][2] / sides[2][0]).toBeCloseTo(3, 6);
    for (const k of [0, 1, 3, 4, 5]) expect(sides[k]).toEqual([0, 0, 0]);
  });
  it("stays where it is when the car turns", () => {
    const sides = SIDES.map((_, k) => [k, 0, 0] as [number, number, number]);
    // Turned a quarter to its left: its left side is where the back was.
    const t = turnedSides(sides, [[0, 0, -1], [0, 1, 0], [1, 0, 0]]);
    expect(t.map((v) => v[0])).toEqual([5, 4, 2, 3, 0, 1]);
  });
  it("is more on one side of the car than on the other, in every dark set, and little of it lights the paint itself", () => {
    for (const [id, look] of Object.entries(LOOKS)) {
      if (look.white) continue;
      const [l, r] = sidesOf(look.studio).map((s) => 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2]);
      expect(Math.max(l, r) / Math.min(l, r), id).toBeGreaterThan(1.2);
      expect(look.soft, id).toBeLessThan(0.3);
    }
  });
  it("leaves the shaping to one lamp, over the car: its flanks are in the shade", () => {
    for (const [id, look] of Object.entries(LOOKS)) {
      if (look.white) continue;
      const [x, y, z] = look.rig.key.at;
      expect(y / Math.hypot(x, z), id).toBeGreaterThan(2);
    }
  });
});
