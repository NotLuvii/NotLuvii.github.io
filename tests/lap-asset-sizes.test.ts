import { readdirSync, statSync } from "node:fs";
import { expect, it } from "vitest";
import { assetSizes } from "../src/build/asset-sizes";

it("every model and texture with its size", () => {
  const sizes = assetSizes();
  const files = (dir: string) => readdirSync(`public/${dir}`).map((f) => `${dir}/${f}`);
  const expected = [...files("models"), ...files("textures")].sort();
  expect(Object.keys(sizes)).toEqual(expected);
  for (const k of expected) expect(sizes[k]).toBe(statSync(`public/${k}`).size);
  expect(sizes["models/car.glb"]).toBeGreaterThan(100_000);
});
