import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/* Build time only (vite.config.ts and tests): never imported by the browser. */

/** The folders the lap loads after its first frame, and which of their files count. */
const FOLDERS: [dir: string, keep: (name: string) => boolean][] = [
  ["models", () => true],
  ["photos", (name) => name.endsWith(".ktx2")],
  ["textures", () => true],
];

/** Every model, photo (KTX2) and texture under `publicDir`, with its size in bytes: paths relative to
    `publicDir` with forward slashes, sorted. The lap's loader counts real bytes against these. */
export function assetSizes(publicDir = "public"): Record<string, number> {
  const found: [string, number][] = [];
  const walk = (rel: string, keep: (name: string) => boolean) => {
    for (const e of readdirSync(join(publicDir, rel), { withFileTypes: true })) {
      const path = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(path, keep);
      else if (keep(e.name)) found.push([path, statSync(join(publicDir, path)).size]);
    }
  };
  for (const [dir, keep] of FOLDERS) if (existsSync(join(publicDir, dir))) walk(dir, keep);
  found.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(found);
}
