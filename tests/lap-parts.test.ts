import { describe, expect, it } from "vitest";
import { assetSizes } from "../src/build/asset-sizes";
import { lapParts, readSizes, type Part } from "../src/lap/loading/parts";

const sizes = assetSizes();
const parts = lapParts({ tier: "high", sizes });
const part = (id: string, from = parts) => from.find((p) => p.id === id) as Part;

describe("what the lap loads, in parts", () => {
  it("the car and the asphalt are in every chapter; the camera only where it hangs", () => {
    expect(part("car").chapters).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(part("asphalt").chapters).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(part("camera").chapters).toEqual([3]);
  });

  it("the light tiers take the lighter car, and nothing the build ships is left out", () => {
    expect(part("car").files).toContain("models/car.glb");
    for (const tier of ["min", "low"] as const) expect(part("car", lapParts({ tier, sizes })).files).toContain("models/car-light.glb");
    const files = new Set([...parts, ...lapParts({ tier: "low", sizes })].flatMap((p) => p.files));
    expect([...files].sort()).toEqual(Object.keys(sizes).sort());
  });

  it("a part weighs its files, and nothing where the build recorded no size", () => {
    for (const p of parts) expect(p.bytes, p.id).toBe(p.files.reduce((s, f) => s + sizes[f], 0));
    expect(lapParts({ tier: "high", sizes: {} }).every((p) => p.bytes === 0)).toBe(true);
  });

  it("reads the sizes the build wrote into the page, and nothing when they're missing or broken", () => {
    const doc = (text: string | null) => ({ getElementById: () => (text === null ? null : { textContent: text }) }) as unknown as Document;
    expect(readSizes(doc('{"models/a.glb":5}'))).toEqual({ "models/a.glb": 5 });
    expect(readSizes(doc(null))).toEqual({});
    expect(readSizes(doc("{not json"))).toEqual({});
    expect(readSizes(doc("[1,2]"))).toEqual({});
  });
});
