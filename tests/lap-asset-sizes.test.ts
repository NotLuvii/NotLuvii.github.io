import { readdirSync, statSync } from "node:fs";
import { expect, it } from "vitest";
import { assetSizes } from "../src/build/asset-sizes";

it("every model, photo and texture with its size", () => {
  const sizes = assetSizes();
  const files = (dir: string, keep: (f: string) => boolean = () => true) =>
    readdirSync(`public/${dir}`)
      .filter(keep)
      .map((f) => `${dir}/${f}`);
  const expected = [...files("models"), ...files("photos", (f) => f.endsWith(".ktx2")), ...files("textures")].sort();
  expect(Object.keys(sizes)).toEqual(expected);
  for (const k of expected) expect(sizes[k]).toBe(statSync(`public/${k}`).size);
  expect(sizes["models/gantry.glb"]).toBe(50300);
});
