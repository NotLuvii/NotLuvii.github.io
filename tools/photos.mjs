/**
 * `npm run photos`: Luvneet's own car photos, from his published photo site, for the lap's hoardings and
 * the paddock's walls.
 *
 * Reads the site's asset map (NotLuvii/ln-photos, ASSET_MAP.md) and keeps its image ids in
 * art/ln-photos-ids.txt, so the tests can check every photo comes from it. Then, for each pick: fetches
 * the published `<id>-lg.webp`, crops it around the centre to its slot's shape (2:1 for a hoarding, 3:2
 * for a wall), resizes it, and encodes it as KTX2 (BasisLZ, with mipmaps) with KTX-Software's `ktx`.
 * Writes public/photos/<id>.ktx2 and public/photos/photos.json, and removes photos no longer picked.
 *
 * Picks are cars and places only: no people, no readable plates, no brand signage (the hoardings carry
 * no brands or words). Luvneet approves them at the Phase 3 preview.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const MAP_URL = "https://raw.githubusercontent.com/NotLuvii/ln-photos/main/ASSET_MAP.md";
const IMAGE_URL = (id) => `https://notluvii.github.io/ln-photos/img/${id}-lg.webp`;

/** The lap's photo slots: the twelve hoarding boards (dressing.ts's photoBoards), then the paddock's
    three walls, left to right. */
export const HOARDINGS = 12;
export const WALLS = 3;

/** Slot sizes: both sides multiples of 4 for block compression, at exactly 2:1 and 3:2. */
const SIZE = { hoarding: [1024, 512], wall: [960, 640] };

/** Which photo goes on which slot. The four boards along the main straight (slots 8–11) and turn 1's
    (slot 0) are the ones the camera sees most; the two near-identical MX-5 profiles sit far apart. */
export const PICKS = [
  { id: "SS002", slot: 8 },
  { id: "AT6011", slot: 9 },
  { id: "SS028", slot: 10 },
  { id: "ATB06", slot: 11 },
  { id: "SSB11", slot: 0 },
  { id: "SSB30", slot: 12 },
  { id: "SS014", slot: 13 },
  { id: "AT6001", slot: 14 },
];

/** The asset map's image ids and each one's project, from its table rows. */
export function parseAssetMap(text) {
  const projects = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\|[^|]*\| `([^`]+)` \| ([^|]+?) \|/.exec(line);
    if (m && !projects.has(m[1])) projects.set(m[1], m[2].trim());
  }
  return projects;
}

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

async function main() {
  const map = parseAssetMap(await (await fetchOk(MAP_URL)).text());
  if (map.size < 50) throw new Error(`The asset map lists only ${map.size} images; has its format changed?`);
  writeFileSync("art/ln-photos-ids.txt", [...map.keys()].sort().join("\n") + "\n");

  const ktx = findKtx();
  const out = "public/photos";
  mkdirSync(out, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), "ln-photos-"));
  const manifest = [];
  try {
    for (const { id, slot } of [...PICKS].sort((a, b) => a.slot - b.slot)) {
      if (!map.has(id)) throw new Error(`${id} isn't on the photo site's asset map`);
      const [width, height] = slot < HOARDINGS ? SIZE.hoarding : SIZE.wall;
      const src = Buffer.from(await (await fetchOk(IMAGE_URL(id))).arrayBuffer());
      const { width: w0, height: h0 } = await sharp(src).metadata();
      // The largest centred crop of the slot's shape.
      const scale = Math.min(w0 / width, h0 / height);
      const cw = Math.round(width * scale);
      const ch = Math.round(height * scale);
      const png = join(work, `${id}.png`);
      await sharp(src)
        .extract({ left: Math.floor((w0 - cw) / 2), top: Math.floor((h0 - ch) / 2), width: cw, height: ch })
        .resize(width, height)
        .png()
        .toFile(png);
      const file = `${id}.ktx2`;
      execFileSync(ktx, ["create", "--format", "R8G8B8A8_SRGB", "--assign-tf", "srgb", "--encode", "basis-lz", "--clevel", "4", "--qlevel", "200", "--generate-mipmap", png, join(out, file)], { stdio: "inherit" });
      manifest.push({ id, file, project: map.get(id), width, height, slot });
      console.log(`${id} → slot ${slot}, ${width}×${height}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  writeFileSync(join(out, "photos.json"), JSON.stringify(manifest, null, 2) + "\n");
  const keep = new Set(["photos.json", ...manifest.map((p) => p.file)]);
  for (const f of readdirSync(out)) if (!keep.has(f)) rmSync(join(out, f));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
