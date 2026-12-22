/**
 * `npm run textures`: the asphalt under the lap, photo-scanned, from Poly Haven (CC0).
 *
 * Reads the texture's file list from Poly Haven's API, fetches the 1k normal (`nor_gl`) and roughness
 * (`Rough`) JPGs into a temporary folder, resizes them with sharp (normals to at most 512 px), and encodes
 * them as KTX2 with mipmaps with KTX-Software's `ktx`: roughness as BasisLZ, normals as UASTC (BasisLZ
 * blocks show in normal maps). Writes public/textures/ and removes what is no longer listed. Nothing
 * downloaded is kept.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

/** The surfaces. The set gives them their colour. */
export const TEXTURES = [{ id: "asphalt_track", size: 1024 }];

const API = (id) => `https://api.polyhaven.com/files/${id}`;
const OUT = "public/textures";

/** The `ktx` tool: KTX_PATH, then KTX-Software's default install folder on Windows, then PATH. */
function findKtx() {
  const candidates = [process.env.KTX_PATH, "C:/Program Files/KTX-Software/bin/ktx.exe"].filter(Boolean);
  return candidates.find((c) => existsSync(c)) ?? "ktx";
}

async function fetchOk(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
}

const download = async (url, file) => writeFileSync(file, Buffer.from(await (await fetchOk(url)).arrayBuffer()));

/** Normal maps are at most this wide: UASTC costs four times BasisLZ, and the bumps read the same. */
const NORMAL_MAX = 512;

/** How each map is encoded: its Poly Haven key, then the ktx options. */
const MAPS = {
  rough: { key: "Rough", args: ["--format", "R8G8B8A8_UNORM", "--assign-tf", "linear", "--encode", "basis-lz", "--clevel", "4", "--qlevel", "200"] },
  normal: { key: "nor_gl", args: ["--format", "R8G8B8A8_UNORM", "--assign-tf", "linear", "--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", "2", "--uastc-rdo-m", "--zstd", "18"] },
};

async function main() {
  const ktx = findKtx();
  const tmp = mkdtempSync(join(tmpdir(), "lap-textures-"));
  mkdirSync(OUT, { recursive: true });
  const written = new Set();
  try {
    for (const { id, size } of TEXTURES) {
      const files = await (await fetchOk(API(id))).json();
      for (const [name, { key, args }] of Object.entries(MAPS)) {
        const jpg = join(tmp, `${id}-${name}.jpg`);
        await download(files[key]["1k"].jpg.url, jpg);
        const png = join(tmp, `${id}-${name}.png`);
        const side = name === "normal" ? Math.min(size, NORMAL_MAX) : size;
        await sharp(jpg).resize(side, side).removeAlpha().ensureAlpha().png().toFile(png);
        const file = `${id}-${name}.ktx2`;
        execFileSync(ktx, ["create", ...args, "--generate-mipmap", png, join(OUT, file)], { stdio: "inherit" });
        written.add(file);
      }
    }
    for (const f of readdirSync(OUT)) if (!written.has(f)) rmSync(join(OUT, f));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
