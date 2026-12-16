import { getBounds, NodeIO, type Document, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { existsSync, statSync } from "node:fs";
import { Color } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { LANDMARKS, type Landmark } from "../src/lap/landmarks";
import { SIGNAL } from "../src/lap/world/line";

/* The hero props as the site serves them: public/models/*.glb, built by `npm run art` from art/props.py. */

const PROPS = ["gantry", "screen", "tower", "bridge", "garage", "paddock", "car-cover"] as const;
type Prop = (typeof PROPS)[number];
const file = (p: Prop) => `public/models/${p}.glb`;
/** The landmark each prop stands in for. */
const STANDS_FOR: Partial<Record<Prop, Landmark["kind"][]>> = {
  gantry: ["gantry", "finish"],
  screen: ["screen"],
  tower: ["tower"],
  bridge: ["bridge"],
  garage: ["garage"],
  paddock: ["paddock"],
};

const docs = {} as Record<Prop, Document>;
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  for (const p of PROPS) if (existsSync(file(p))) docs[p] = await io.read(file(p));
});

const nodes = (p: Prop) => docs[p].getRoot().listNodes();
const node = (p: Prop, name: string) => nodes(p).find((n) => n.getName() === name);
const materialsOf = (n: Node) => n.getMesh()?.listPrimitives().map((pr) => pr.getMaterial()?.getName()) ?? [];
function triangles(p: Prop) {
  let n = 0;
  for (const mesh of docs[p].getRoot().listMeshes())
    for (const pr of mesh.listPrimitives()) n += (pr.getIndices()?.getCount() ?? pr.getAttribute("POSITION")!.getCount()) / 3;
  return n;
}
/** A node's bounds in the prop's frame (y up, front toward −z). */
function boundsOf(n: Node) {
  const { min, max } = getBounds(n);
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}
function uvRange(n: Node) {
  const uv = n.getMesh()!.listPrimitives()[0].getAttribute("TEXCOORD_0")!;
  return { min: uv.getMinNormalized([]), max: uv.getMaxNormalized([]) };
}
/** True for a colour of the signal's hue, at any brightness. */
const signal = new Color(SIGNAL);
function isSignal(rgb: number[]) {
  const top = Math.max(...rgb);
  if (top < 0.05) return false;
  const want = [signal.r, signal.g, signal.b];
  const most = Math.max(...want);
  return rgb.every((c, i) => Math.abs(c / top - want[i] / most) < 0.03);
}

describe("the hero props", () => {
  it("are all there, Meshopt-compressed, each under 12,000 triangles and 150 KB", () => {
    for (const p of PROPS) {
      expect(existsSync(file(p)), p).toBe(true);
      expect(statSync(file(p)).size, p).toBeLessThanOrEqual(150 * 1024);
      expect(docs[p].getRoot().listExtensionsUsed().map((e) => e.extensionName), p).toContain("EXT_meshopt_compression");
      expect(triangles(p), p).toBeLessThanOrEqual(12_000);
      expect(triangles(p), p).toBeGreaterThan(12);
    }
  });

  it("each has the parts the lap needs, by name and material", () => {
    for (let i = 0; i < 5; i++) expect(materialsOf(node("gantry", `gantry-light-${i}`)!)).toEqual(["signal-light"]);
    for (let i = 0; i < 10; i++) expect(materialsOf(node("tower", `tower-row-${i}`)!), `row ${i}`).toEqual(["tower-row"]);
    for (const p of ["screen", "bridge"] as const) expect(materialsOf(node(p, "screen")!), p).toEqual(["screen"]);
    expect(materialsOf(node("garage", "garage-wall")!)).toEqual(["garage-wall"]);
    for (let i = 0; i < 3; i++) expect(materialsOf(node("paddock", `paddock-wall-${i}`)!)).toEqual(["photo-wall"]);
    expect(node("paddock", "paddock-glass")).toBeDefined();
  });

  it("orders the tower's rows from the top down", () => {
    const tops = Array.from({ length: 10 }, (_, i) => boundsOf(node("tower", `tower-row-${i}`)!).max[1]);
    for (let i = 1; i < 10; i++) expect(tops[i]).toBeLessThan(tops[i - 1]);
    expect(Math.min(...Array.from({ length: 10 }, (_, i) => boundsOf(node("tower", `tower-row-${i}`)!).min[1]))).toBeGreaterThanOrEqual(4 - 0.05);
  });

  it("gives every picture surface the whole of its image, at the shape it will show", () => {
    const faces: [Prop, string, number][] = [
      ["screen", "screen", 16 / 9],
      ["garage", "garage-wall", 0],
      ["paddock", "paddock-wall-0", 3 / 2],
      ["paddock", "paddock-wall-1", 3 / 2],
      ["paddock", "paddock-wall-2", 3 / 2],
      ["bridge", "screen", 0],
    ];
    for (const [p, name, aspect] of faces) {
      const n = node(p, name)!;
      const { min, max } = uvRange(n);
      expect(min.slice(0, 2).map((v) => Math.round(v * 1000) / 1000), `${p} ${name}`).toEqual([0, 0]);
      expect(max.slice(0, 2).map((v) => Math.round(v * 1000) / 1000), `${p} ${name}`).toEqual([1, 1]);
      const { size } = boundsOf(n);
      // A face toward the front: wide across x, tall in y, thin in z.
      expect(size[2], `${p} ${name}`).toBeLessThan(0.05);
      if (aspect) expect(size[0] / size[1], `${p} ${name}`).toBeCloseTo(aspect, 2);
    }
  });

  it("faces every picture surface to the front, toward the approaching camera", () => {
    for (const [p, name] of [["screen", "screen"], ["bridge", "screen"], ["garage", "garage-wall"], ["paddock", "paddock-wall-1"]] as const) {
      const pr = node(p, name)!.getMesh()!.listPrimitives()[0];
      const normals = pr.getAttribute("NORMAL")!;
      for (let i = 0; i < normals.getCount(); i++) expect(normals.getElement(i, [])[2], `${p} ${name}`).toBeLessThan(-0.99);
    }
  });

  it("uses the signal colour only on the gantry's lights", () => {
    for (const p of PROPS)
      for (const m of docs[p].getRoot().listMaterials()) {
        const lit = isSignal(m.getBaseColorFactor().slice(0, 3)) || isSignal(m.getEmissiveFactor());
        expect(lit, `${p}: ${m.getName()}`).toBe(p === "gantry" && m.getName() === "signal-light");
      }
    expect(docs.gantry.getRoot().listMaterials().some((m) => m.getName() === "signal-light" && isSignal(m.getEmissiveFactor()))).toBe(true);
  });

  it("shades every prop with its baked ambient occlusion", () => {
    for (const p of PROPS)
      for (const mesh of docs[p].getRoot().listMeshes())
        for (const pr of mesh.listPrimitives()) expect(pr.getAttribute("COLOR_0"), `${p}: ${mesh.getName()}`).not.toBeNull();
  });

  it("stands every prop on the ground", () => {
    for (const p of PROPS) {
      const { min } = getBounds(docs[p].getRoot().listScenes()[0]);
      expect(Math.abs(min[1]), p).toBeLessThanOrEqual(0.05);
    }
  });

  it("agrees with the lap on each landmark's size", () => {
    for (const [p, kinds] of Object.entries(STANDS_FOR) as [Prop, Landmark["kind"][]][]) {
      const { min, max } = getBounds(docs[p].getRoot().listScenes()[0]);
      const across = [max[0] - min[0], max[2] - min[2]].sort((a, b) => a - b);
      for (const l of LANDMARKS.filter((l) => kinds.includes(l.kind))) {
        const want = [l.size[0], l.size[2]].sort((a, b) => a - b);
        expect(across[0], `${p} narrow side`).toBeLessThanOrEqual(want[0] + 1);
        expect(across[1], `${p} wide side`).toBeLessThanOrEqual(want[1] + 1);
        expect(across[1], `${p} wide side`).toBeGreaterThanOrEqual(want[1] - 2);
        expect(max[1], `${p} height`).toBeLessThanOrEqual(l.height + l.size[1] + 1);
      }
    }
  });

  it("makes the covered car a car's size", () => {
    const { min, max } = getBounds(docs["car-cover"].getRoot().listScenes()[0]);
    const [x, y, z] = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    expect(x).toBeCloseTo(4.4, 0);
    expect(y).toBeCloseTo(1.2, 0);
    expect(z).toBeCloseTo(1.9, 0);
  });
});
