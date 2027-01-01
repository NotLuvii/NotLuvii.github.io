/**
 * The lap's 3D models, from the downloaded originals to the files the site serves:
 *
 *   npm run art
 *
 * The originals aren't in the repo. Put them where it looks (the README's credits link to both):
 *   art/source/f2004/scene.gltf                             "2004 Ferrari F2004", glTF, from Sketchfab
 *   art/source/polyhaven/security_camera_01/*.gltf          "Security Camera 01", 1k glTF, from Poly Haven
 *
 * `art/car.py` and `art/camera.py` run in a Blender of their own (`--background --factory-startup`: no
 * window, no user settings, never the Blender you have open) and export into art/export/. Each GLB is then
 * welded, pruned and Meshopt-compressed into public/models/. Set BLENDER_PATH to use a particular Blender;
 * otherwise the newest one under Program Files is used, then `blender` on the PATH.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const versionOf = (name) => (name.match(/\d+(?:\.\d+)*/)?.[0] ?? "0").split(".").map(Number);
const newestFirst = (a, b) => {
  const x = versionOf(a);
  const y = versionOf(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((y[i] ?? 0) !== (x[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
  return 0;
};

/** Which Blender to run: BLENDER_PATH, else the newest `Blender Foundation/Blender <version>/blender.exe`,
    else `blender` on the PATH. */
export function findBlender(
  env = process.env,
  fs = { exists: existsSync, list: (dir) => readdirSync(dir) },
  programFiles = env.ProgramFiles ?? "C:/Program Files",
) {
  if (env.BLENDER_PATH) return env.BLENDER_PATH;
  const root = `${programFiles}/Blender Foundation`;
  let names = [];
  try {
    names = fs.list(root);
  } catch {
    names = [];
  }
  for (const name of names.filter((n) => /^Blender\b/.test(n)).sort(newestFirst)) {
    const exe = `${root}/${name}/blender.exe`;
    if (fs.exists(exe)) return exe;
  }
  return "blender";
}

/** Written into the car's files, so its credit goes wherever they do. */
const CAR_CREDIT = '"2004 Ferrari F2004" by Dave Love SketchFab (https://sketchfab.com/3d-models/2004-ferrari-f2004-827e64acecba4f008759ae30a5bfeecc), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); repainted and cut into parts';

/** The light baked into the painted bodywork (`_LIT_A` and `_LIT_B`, src/lap/set/lit.ts), as its square root, so that the
    dark has as many steps as the bright, and in 64 steps, which pack into half the room 256 do. The other parts' is
    worked out as they load. And how much sky each point sees, once: Blender writes it three times over, as a grey. */
function packLight(doc) {
  const bytes = (p, name, normalized, of) => {
    const a = p.getAttribute(name);
    if (!a) return;
    const to = new Uint8Array(4 * a.getCount()).fill(normalized ? 255 : 0);
    for (let i = 0; i < a.getCount(); i++) to.set(of(a.getElement(i, [])), 4 * i);
    p.setAttribute(name, doc.createAccessor().setType("VEC4").setNormalized(normalized).setArray(to).setBuffer(a.getBuffer()));
    a.dispose();
  };
  for (const mesh of doc.getRoot().listMeshes())
    for (const p of mesh.listPrimitives()) {
      for (const name of ["_LIT_A", "_LIT_B"]) {
        if (/:paint(\.\d+)?$/.test(mesh.getName())) bytes(p, name, false, (v) => v.slice(0, 3).map((x) => Math.round(63 * Math.sqrt(Math.min(1, Math.max(0, x))))));
        else p.setAttribute(name, null);
      }
      if (mesh.getName().includes(":")) bytes(p, "COLOR_0", true, (v) => [Math.round(255 * v[0])]);
    }
}

/** Weld, prune and Meshopt-compress one GLB. Named parts stay separate meshes: nothing is joined here, and
    every vertex attribute stays, UVs included: the site puts its own pictures on the parts that have them. */
export async function compress(input, output, copyright) {
  const { NodeIO } = await import("@gltf-transform/core");
  const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
  const { dedup, meshopt, prune, weld } = await import("@gltf-transform/functions");
  const { MeshoptDecoder, MeshoptEncoder } = await import("meshoptimizer");
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(input);
  packLight(doc);
  await doc.transform(dedup(), weld(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: "high" }));
  if (copyright) doc.getRoot().getAsset().copyright = copyright;
  await io.write(output, doc);
}

async function main() {
  const { default: sharp } = await import("sharp");
  const blender = findBlender();
  const out = resolve("art/export");
  mkdirSync(out, { recursive: true });
  console.log(`Blender: ${blender}`);
  const run = (script, ...args) => {
    const r = spawnSync(blender, ["--background", "--factory-startup", "--python-exit-code", "1", "--python", resolve(script), "--", ...args], { stdio: "inherit" });
    if (r.status !== 0) throw new Error(`Blender failed (${r.error?.message ?? `exit ${r.status}`})`);
  };
  const file = (name) => join(out, name);
  run("art/car.py", resolve("art/source/f2004/scene.gltf"), file("car.glb"), file("car-light.glb"), file("car-shadow.png"));
  const folder = resolve("art/source/polyhaven/security_camera_01");
  run("art/camera.py", join(folder, readdirSync(folder).find((f) => f.endsWith(".gltf"))), file("camera.glb"));
  mkdirSync("public/models", { recursive: true });
  const kb = (f) => `${(statSync(f).size / 1024).toFixed(1)} KB`;
  for (const name of ["car.glb", "car-light.glb", "camera.glb"]) {
    const dest = join("public/models", name);
    await compress(file(name), dest, name.startsWith("car") ? CAR_CREDIT : undefined);
    console.log(`${name.padEnd(16)} ${kb(file(name)).padStart(10)} → ${kb(dest)}`);
  }
  await sharp(file("car-shadow.png")).webp({ quality: 82 }).toFile("public/models/car-shadow.webp");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
