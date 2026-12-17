/**
 * `npm run photos`: Luvneet's own car photos, from the LN Photos site, as published, for the lap's hoardings and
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
 *
 *   npm run photos                         build the photos and their manifest
 *   node tools/photos.mjs --sheet <png>    only draw a sheet of the picks, cropped as built, for review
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
export const SIZE = { hoarding: [1024, 512], wall: [960, 640] };

/** Which photo goes on which slot. The four boards along the main straight (slots 8–11) and turn 1's
    (slot 0) are the ones the camera sees most; the two near-identical MX-5 profiles sit far apart.
    `hide` blurs regions of the built copy, in the slot's pixels: a number plate, or a dealer plate's logo
    and lettering (the boards carry no brands or words). */
export const PICKS = [
  { id: "SS002", slot: 8 },
  { id: "AT6011", slot: 9, hide: [{ left: 528, top: 388, width: 52, height: 38 }] },
  { id: "SS028", slot: 10 },
  { id: "ATB06", slot: 11 },
  { id: "SSB11", slot: 0 },
  { id: "SSB30", slot: 12 },
  { id: "SS014", slot: 13, hide: [{ left: 312, top: 406, width: 60, height: 38 }] },
  { id: "AT6001", slot: 14, hide: [{ left: 512, top: 393, width: 42, height: 26 }] },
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

/** Where each slot is, in words, for the review sheet. */
const SLOT_NAMES = { 0: "turn 1 board", 8: "main straight, board 1", 9: "main straight, board 2", 10: "main straight, board 3", 11: "main straight, board 4", 12: "paddock wall, left", 13: "paddock wall, middle", 14: "paddock wall, right" };

/** The PNG with each region blurred past reading, and nothing outside them touched. */
export async function hide(png, regions) {
  const parts = await Promise.all(
    regions.map(async (r) => ({
      input: await sharp(png).extract(r).blur(Math.max(4, Math.min(r.width, r.height) / 3)).toBuffer(),
      left: r.left,
      top: r.top,
    })),
  );
  return parts.length ? sharp(png).composite(parts).png().toBuffer() : png;
}

/** The published photo cropped around its centre to its slot's shape and size, as a PNG, with the
    pick's hidden regions blurred. */
async function crop(id, slot) {
  const [width, height] = slot < HOARDINGS ? SIZE.hoarding : SIZE.wall;
  const src = Buffer.from(await (await fetchOk(IMAGE_URL(id))).arrayBuffer());
  const { width: w0, height: h0 } = await sharp(src).metadata();
  // The largest centred crop of the slot's shape.
  const scale = Math.min(w0 / width, h0 / height);
  const cw = Math.round(width * scale);
  const ch = Math.round(height * scale);
  const png = await sharp(src)
    .extract({ left: Math.floor((w0 - cw) / 2), top: Math.floor((h0 - ch) / 2), width: cw, height: ch })
    .resize(width, height)
    .png()
    .toBuffer();
  return { png: await hide(png, PICKS.find((p) => p.id === id)?.hide ?? []), width, height };
}

/** A sheet of the picks, two across, each labelled with its id, its project and the slot it fills. */
async function sheet(path, projects) {
  const W = 720;
  const LABEL = 34;
  const cells = await Promise.all(
    [...PICKS].sort((a, b) => a.slot - b.slot).map(async ({ id, slot }) => {
      const { png } = await crop(id, slot);
      const image = await sharp(png).resize(W).png().toBuffer();
      const { height } = await sharp(image).metadata();
      const text = `${id} · ${projects.get(id) ?? "?"} → ${SLOT_NAMES[slot] ?? `slot ${slot}`}`.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      const label = Buffer.from(`<svg width="${W}" height="${LABEL}"><rect width="100%" height="100%" fill="#111"/><text x="10" y="23" font-family="Segoe UI, sans-serif" font-size="17" fill="#ddd">${text}</text></svg>`);
      return { image, label, height: height + LABEL };
    }),
  );
  const rowHeight = Math.max(...cells.map((c) => c.height));
  const composite = cells.flatMap((c, i) => {
    const left = (i % 2) * (W + 10);
    const top = Math.floor(i / 2) * (rowHeight + 10);
    return [
      { input: c.image, left, top },
      { input: c.label, left, top: top + c.height - LABEL },
    ];
  });
  await sharp({ create: { width: 2 * W + 10, height: Math.ceil(cells.length / 2) * (rowHeight + 10), channels: 3, background: "#111" } })
    .composite(composite)
    .png()
    .toFile(path);
  console.log(`${cells.length} photos on ${path}`);
}

async function main() {
  const map = parseAssetMap(await (await fetchOk(MAP_URL)).text());
  const sheetAt = process.argv.indexOf("--sheet");
  if (sheetAt > 0) return sheet(process.argv[sheetAt + 1], map);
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
      const { png: image, width, height } = await crop(id, slot);
      const png = join(work, `${id}.png`);
      writeFileSync(png, image);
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
