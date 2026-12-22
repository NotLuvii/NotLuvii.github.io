import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assetSizes } from "../src/build/asset-sizes";
import { lapParts, readPhotos, readSizes, type Part } from "../src/lap/loading/parts";

const sizes = assetSizes();
const photos = (JSON.parse(readFileSync("public/photos/photos.json", "utf8")) as { id: string; file: string }[]).map((p) => ({
  id: p.id,
  file: p.file,
  at: [0, 0, 0] as [number, number, number],
}));
const parts = lapParts({ photos, sizes });
const part = (id: string) => parts.find((p) => p.id === id) as Part;

describe("what the lap loads, in parts", () => {
  it("each prop where its landmarks are", () => {
    expect(part("prop:gantry").chapters).toEqual([0, 6]);
    expect(part("prop:screen").chapters).toEqual([1, 2]);
    expect(part("prop:tower").chapters).toEqual([2]);
    expect(part("prop:bridge").chapters).toEqual([3]);
    expect(part("prop:garage").chapters).toEqual([4]);
    expect(part("prop:paddock").chapters).toEqual([5]);
    // The car under its cover, nearest the camera at t 0.904, in the paddock.
    expect(part("prop:car-cover").chapters).toEqual([5]);
    expect(part("prop:gantry").files).toEqual(["models/gantry.glb"]);
  });

  it("every file in exactly one part", () => {
    const files = parts.flatMap((p) => p.files).sort();
    expect(files).toEqual(Object.keys(sizes).sort());
  });

  it("a part weighs its files", () => {
    const pit = part("surfaces:pit");
    expect(pit.bytes).toBe(pit.files.reduce((s, f) => s + sizes[f], 0));
    expect(pit.files.map((f) => f.replace("textures/", ""))).toEqual(["asphalt_pit_lane-color.ktx2", "asphalt_pit_lane-normal.ktx2", "asphalt_pit_lane-rough.ktx2"]);
    expect(lapParts({ photos, sizes: {} }).every((p) => p.bytes === 0)).toBe(true);
  });

  it("the surfaces are seen everywhere, the pit lane's only there", () => {
    expect(part("surfaces:lap").chapters).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(part("surfaces:pit").chapters).toEqual([4]);
    expect(part("surfaces:lap").files).toContain("textures/moonless_golf.hdr");
  });

  it("a photo is a part of its own, in the chapter nearest where it hangs", () => {
    const one = lapParts({ photos: [{ id: "X", file: "X.ktx2", at: [0, 0, 0] }], sizes: { "photos/X.ktx2": 7 } }).find((p) => p.id === "photo:X") as Part;
    expect(one).toMatchObject({ kind: "photo", files: ["photos/X.ktx2"], bytes: 7 });
    expect(one.chapters).toHaveLength(1);
  });

  it("reads the sizes the build wrote into the page, and nothing when they're missing or broken", () => {
    const doc = (text: string | null) => ({ getElementById: () => (text === null ? null : { textContent: text }) }) as unknown as Document;
    expect(readSizes(doc('{"models/a.glb":5}'))).toEqual({ "models/a.glb": 5 });
    expect(readSizes(doc(null))).toEqual({});
    expect(readSizes(doc("{not json"))).toEqual({});
    expect(readSizes(doc("[1,2]"))).toEqual({});
  });

  it("reads the photo list the build wrote into the page: whole entries only, and none when it's missing or broken", () => {
    const doc = (text: string | null) => ({ getElementById: (id: string) => (text === null || id !== "lap-photos" ? null : { textContent: text }) }) as unknown as Document;
    expect(readPhotos(doc('[{"id":"A","file":"A.ktx2","slot":0},{"id":"B"},null]'))).toEqual([{ id: "A", file: "A.ktx2", slot: 0 }]);
    for (const bad of [null, "{not json", '{"id":"A"}']) expect(readPhotos(doc(bad))).toEqual([]);
  });
});
