import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { HOARDINGS, hide, PICKS, SIZE } from "../tools/photos.mjs";

/** A black-and-white checkerboard of 2-pixel squares, as raw RGB. */
async function checkerboard(width: number, height: number) {
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) raw.fill((Math.floor(x / 2) + Math.floor(y / 2)) % 2 ? 255 : 0, (y * width + x) * 3, (y * width + x) * 3 + 3);
  return sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

const pixels = async (png: Buffer) => (await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })).data;

describe("the photos tool", () => {
  it("blurs only the regions a pick hides, so a plate there can't be read", async () => {
    const [W, H] = [64, 48];
    const region = { left: 20, top: 12, width: 24, height: 16 };
    const before = await pixels(await checkerboard(W, H));
    const after = await pixels(await hide(await checkerboard(W, H), [region]));
    const inside = (x: number, y: number) => x >= region.left && x < region.left + region.width && y >= region.top && y < region.top + region.height;
    let changedOutside = 0;
    const centre: number[] = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3;
        if (!inside(x, y)) changedOutside += before[i] !== after[i] ? 1 : 0;
        else if (x >= region.left + 4 && x < region.left + region.width - 4 && y >= region.top + 4 && y < region.top + region.height - 4) centre.push(after[i]);
      }
    expect(changedOutside).toBe(0);
    // The checkerboard's 0/255 detail is gone in the middle of the region: every pixel near mid-grey.
    expect(Math.min(...centre)).toBeGreaterThan(80);
    expect(Math.max(...centre)).toBeLessThan(175);
  });

  it("keeps every hidden region inside its slot", () => {
    for (const { id, slot, hide: regions = [] } of PICKS) {
      const [w, h] = slot < HOARDINGS ? SIZE.hoarding : SIZE.wall;
      for (const r of regions) {
        expect(r.left, id).toBeGreaterThanOrEqual(0);
        expect(r.top, id).toBeGreaterThanOrEqual(0);
        expect(r.left + r.width, id).toBeLessThanOrEqual(w);
        expect(r.top + r.height, id).toBeLessThanOrEqual(h);
      }
    }
  });

  it("hides the plates: SS014's number plate and the dealer plates on both trucks", () => {
    for (const id of ["SS014", "AT6011", "AT6001"]) expect(PICKS.find((p) => p.id === id)?.hide?.length, id).toBeGreaterThan(0);
  });
});
