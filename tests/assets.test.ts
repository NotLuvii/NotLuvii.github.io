import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findBlender } from "../tools/art.mjs";
import { TEXTURES } from "../tools/textures.mjs";

/** The README's Credits section: from its heading to the next second-level heading. */
function credits(): string {
  const readme = readFileSync("README.md", "utf8");
  const start = readme.indexOf("\n## Credits");
  if (start < 0) return "";
  const rest = readme.slice(start + 1);
  const end = rest.indexOf("\n## ", 3);
  return end < 0 ? rest : rest.slice(0, end);
}

const filesIn = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true })
        .map(String)
        .filter((f) => statSync(join(dir, f)).isFile())
        .map((f) => join(dir, f).replaceAll("\\", "/"))
    : [];

const KB = 1024;
const sizes = (files: string[]) => files.map((f) => ({ f, bytes: statSync(f).size }));

describe("asset credits", () => {
  const ASSET_FOLDERS = [
    "public/sequences/f1",
    "public/sequences/delta",
    "public/sequences/pit",
    "public/sequences/traffic",
    "public/models",
    "public/textures",
  ];

  it("names every asset folder in the README's Credits", () => {
    const text = credits();
    for (const folder of ASSET_FOLDERS) expect(text, folder).toContain(`\`${folder}/\``);
  });

  it("carries the car's credit inside its files", () => {
    for (const f of ["car.glb", "car-light.glb"]) {
      const glb = readFileSync(`public/models/${f}`);
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8"));
      expect(json.asset.copyright, f).toMatch(/2004 Ferrari F2004.*Dave Love SketchFab.*CC BY 4\.0/);
    }
  });

  it("credits the traffic footage to its author, with its licence", () => {
    const text = credits();
    expect(text).toContain("Thomas1313");
    expect(text).toContain("CC BY-SA 4.0");
  });

  it("credits the KTX2 transcoder the build bundles from three.js, with its licence", () => {
    const text = credits();
    expect(text).toContain("`assets/basis_transcoder-*`");
    expect(text).toMatch(/Binomial LLC \| Apache-2\.0/);
  });

  it("credits the Meshopt decoder that ships to visitors with the models, with its licence", () => {
    const text = credits();
    expect(text).not.toContain("meshoptimizer (MIT) at build time only");
    expect(text).toMatch(/meshoptimizer's decoder[^.]*\(MIT\)[^.]*models/);
  });

  it("credits the photo-scanned asphalt to Poly Haven, CC0, by name", () => {
    const text = credits();
    expect(text).toContain("Poly Haven");
    expect(text).toContain("CC0");
    for (const { id } of [...TEXTURES]) expect(text, id).toContain(id);
  });

  it("credits the race car to its author, in the words its licence asks for, and claims no marks", () => {
    const text = credits();
    expect(text).toContain("2004 Ferrari F2004");
    expect(text).toContain("https://sketchfab.com/3d-models/2004-ferrari-f2004-827e64acecba4f008759ae30a5bfeecc");
    expect(text).toContain("Dave Love SketchFab");
    expect(text).toMatch(/CC[- ]BY[- ]4\.0/);
  });

  it("credits the typeface, with its licence", () => {
    expect(credits()).toMatch(/Archivo[^\n]*OFL-1\.1/);
  });

  it("credits every model and texture file by its folder", () => {
    const text = credits();
    for (const dir of ["public/models", "public/textures"])
      for (const f of filesIn(dir)) expect(text, f).toContain(`\`${dir}/\``);
  });
});

describe("asset sizes", () => {
  it("keeps the car under 1 MB, the light one under 700 KB, and what a phone loads under 1 MB", () => {
    const of = (f: string) => statSync(`public/models/${f}`).size;
    expect(of("car.glb")).toBeLessThanOrEqual(1024 * KB);
    expect(of("car-light.glb")).toBeLessThanOrEqual(700 * KB);
    expect(of("car-light.glb") + of("camera.glb") + of("car-shadow.webp")).toBeLessThanOrEqual(1024 * KB);
  });

  it("keeps each app's recording under 4.5 MB (6 MB for the one that's video), whichever size of it a visitor gets", () => {
    for (const name of ["f1", "delta", "traffic", "pit"]) {
      const bytes = (files: string[]) => sizes(files).reduce((a, f) => a + f.bytes, 0);
      const all = filesIn(`public/sequences/${name}`);
      for (const [form, other] of [["desktop", "phone"], ["phone", "desktop"]]) {
        const got = all.filter((f) => !f.includes(`/${other}/`));
        expect(bytes(got), `${name}, ${form}`).toBeLessThanOrEqual((name === "traffic" ? 6 : 4.5) * KB * KB);
        // The basic page has a phone's frame for each sector's app; the pit lane's are stills there.
        if (name !== "pit") expect(got.some((f) => f.includes(`/${form}/`)), `${name} has a ${form} recording`).toBe(true);
      }
    }
  });
});

describe("the textures", () => {
  it("are exactly each texture's normal and roughness maps", () => {
    const expected = TEXTURES.flatMap(({ id }) => ["normal", "rough"].map((m) => `public/textures/${id}-${m}.ktx2`));
    expect(filesIn("public/textures").sort()).toEqual(expected.sort());
  });

  it("stay under 1 MB in all", () => {
    expect(sizes(filesIn("public/textures")).reduce((a, t) => a + t.bytes, 0)).toBeLessThanOrEqual(KB * KB);
  });
});

describe("finding Blender for `npm run art`", () => {
  const fs = (dirs: string[]) => ({
    exists: (p: string) => p.endsWith("blender.exe") && dirs.some((d) => p.includes(d)),
    list: () => dirs,
  });

  it("uses BLENDER_PATH when it is set", () => {
    expect(findBlender({ BLENDER_PATH: "D:/tools/blender.exe" }, fs(["Blender 5.3"]), "C:/Program Files")).toBe(
      "D:/tools/blender.exe",
    );
  });

  it("otherwise picks the newest Blender under Program Files, comparing versions as numbers", () => {
    const found = findBlender({}, fs(["Blender 4.4", "Blender 10.0", "Blender 5.3"]), "C:/Program Files");
    expect(found).toBe("C:/Program Files/Blender Foundation/Blender 10.0/blender.exe");
  });

  it("falls back to `blender` on the PATH when none is installed there", () => {
    expect(findBlender({}, fs([]), "C:/Program Files")).toBe("blender");
  });
});
