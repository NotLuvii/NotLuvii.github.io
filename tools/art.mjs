/**
 * The lap's 3D props, from source to the files the site serves:
 *
 *   npm run art                     build every prop, compress into public/models/
 *   npm run art -- --thumbs <dir>   also render a thumbnail of each prop into <dir>
 *
 * `art/props.py` builds the props in a Blender of its own (`--background --factory-startup`: no window, no
 * user settings, never the Blender you have open) and exports one GLB per prop into art/export/. Each GLB is
 * then welded, pruned and Meshopt-compressed into public/models/. Set BLENDER_PATH to use a particular
 * Blender; otherwise the newest one under Program Files is used, then `blender` on the PATH.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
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

/** Weld, prune and Meshopt-compress one GLB. Named parts stay separate meshes: nothing is joined here, and
    every vertex attribute stays, UVs included: the site puts its own pictures on the parts that have them. */
export async function compress(input, output) {
  const { NodeIO } = await import("@gltf-transform/core");
  const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
  const { dedup, meshopt, prune, weld } = await import("@gltf-transform/functions");
  const { MeshoptDecoder, MeshoptEncoder } = await import("meshoptimizer");
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(input);
  await doc.transform(dedup(), weld(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: "high" }));
  await io.write(output, doc);
}

async function main(args) {
  const thumbs = args.includes("--thumbs") ? resolve(args[args.indexOf("--thumbs") + 1]) : null;
  const blender = findBlender();
  const out = resolve("art/export");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  console.log(`Blender: ${blender}`);
  const run = spawnSync(
    blender,
    ["--background", "--factory-startup", "--python-exit-code", "1", "--python", resolve("art/props.py"), "--", "--out", out, ...(thumbs ? ["--thumbs", thumbs] : [])],
    { stdio: "inherit" },
  );
  if (run.status !== 0) {
    console.error(`Blender failed (${run.error?.message ?? `exit ${run.status}`})`);
    process.exit(1);
  }
  mkdirSync("public/models", { recursive: true });
  const kb = (f) => `${(statSync(f).size / 1024).toFixed(1)} KB`;
  for (const name of readdirSync(out).filter((f) => f.endsWith(".glb")).sort()) {
    const dest = join("public/models", name);
    await compress(join(out, name), dest);
    console.log(`${name.padEnd(16)} ${kb(join(out, name)).padStart(10)} → ${kb(dest)}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main(process.argv.slice(2));
