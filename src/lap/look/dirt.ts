import { DataTexture, LinearFilter, RedFormat, UnsignedByteType } from "three";
import { rng } from "../world/random";

/** The lens dirt, generated (no asset, no licence): soft specks and a few faint smudges on mostly clean
    glass, one channel. It shows only where bloom and streaks light it. Deterministic for a seed. */
export function lensDirt(size = 256, seed = 7): DataTexture {
  const random = rng(seed);
  const field = new Float32Array(size * size);
  const blob = (cx: number, cy: number, r: number, peak: number) => {
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(size - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(size - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d >= 1) continue;
        // Soft all the way to the rim.
        const v = peak * (1 - d * d) * (1 - d * d);
        const i = y * size + x;
        field[i] = Math.max(field[i], v);
      }
  };
  const s = size / 256;
  // Smudges: wide and faint.
  for (let i = 0; i < 5; i++) blob(random() * size, random() * size, (30 + random() * 40) * s, 0.06 + random() * 0.06);
  // Specks: small and brighter, more of them towards the edges of the glass.
  for (let i = 0; i < 48; i++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(0.15 + random() * 0.85) * 0.5 * size;
    blob(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, (3 + random() * 7) * s, 0.4 + random() * 0.5);
  }
  const data = new Uint8Array(size * size);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(Math.min(1, field[i]) * 255);
  const texture = new DataTexture(data, size, size, RedFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.name = "look:lens-dirt";
  texture.needsUpdate = true;
  return texture;
}
