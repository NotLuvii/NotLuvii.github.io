import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findBlender } from "../tools/art.mjs";
import { HDRI, TEXTURES } from "../tools/textures.mjs";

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
    "public/sequences/scam",
    "public/sequences/resume",
    "public/sequences/traffic",
    "public/models",
    "public/photos",
    "public/textures",
  ];

  it("names every asset folder in the README's Credits", () => {
    const text = credits();
    for (const folder of ASSET_FOLDERS) expect(text, folder).toContain(`\`${folder}/\``);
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

  it("credits the Meshopt decoder that ships to visitors with the props, with its licence", () => {
    const text = credits();
    expect(text).not.toContain("meshoptimizer (MIT) at build time only");
    expect(text).toMatch(/meshoptimizer's decoder[^.]*\(MIT\)[^.]*props/);
  });

  it("credits the photo-scanned textures and the night sky to Poly Haven, CC0, by name", () => {
    const text = credits();
    expect(text).toContain("Poly Haven");
    expect(text).toContain("CC0");
    for (const { id } of [...TEXTURES, HDRI]) expect(text, id).toContain(id);
  });

  it("credits every model, photo and texture file by its folder", () => {
    const text = credits();
    for (const dir of ["public/models", "public/photos", "public/textures"])
      for (const f of filesIn(dir)) expect(text, f).toContain(`\`${dir}/\``);
  });
});

describe("asset sizes", () => {
  it("keeps each model under 150 KB, and all of them under 600 KB", () => {
    const models = sizes(filesIn("public/models").filter((f) => f.endsWith(".glb")));
    for (const { f, bytes } of models) expect(bytes, f).toBeLessThanOrEqual(150 * KB);
    expect(models.reduce((a, m) => a + m.bytes, 0)).toBeLessThanOrEqual(600 * KB);
  });

  it("keeps each photo under 220 KB, and all of them under 1.6 MB", () => {
    const photos = sizes(filesIn("public/photos").filter((f) => /\.(ktx2|webp)$/.test(f)));
    for (const { f, bytes } of photos) expect(bytes, f).toBeLessThanOrEqual(220 * KB);
    expect(photos.reduce((a, p) => a + p.bytes, 0)).toBeLessThanOrEqual(1.6 * KB * KB);
  });
});

describe("the textures", () => {
  it("are exactly each texture's colour, normal and roughness maps, and the night sky", () => {
    const expected = [...TEXTURES.flatMap(({ id }) => ["color", "normal", "rough"].map((m) => `public/textures/${id}-${m}.ktx2`)), `public/textures/${HDRI.id}.hdr`];
    expect(filesIn("public/textures").sort()).toEqual(expected.sort());
  });

  it("stay under 3 MB in all", () => {
    expect(sizes(filesIn("public/textures")).reduce((a, t) => a + t.bytes, 0)).toBeLessThanOrEqual(3 * KB * KB);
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
