import { RedFormat, UnsignedByteType } from "three";
import { describe, expect, it } from "vitest";
import { lensDirt } from "../src/lap/look/dirt";

/** Groups of 4-connected pixels above `level` (0–255). */
function components(data: Uint8Array, size: number, level: number): number {
  const seen = new Uint8Array(size * size);
  let n = 0;
  for (let i = 0; i < size * size; i++) {
    if (seen[i] || data[i] <= level) continue;
    n++;
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % size;
      const y = (j - x) / size;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const k = ny * size + nx;
        if (!seen[k] && data[k] > level) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
  }
  return n;
}

describe("the lens dirt", () => {
  const dirt = lensDirt(256, 7);
  const data = dirt.image.data as Uint8Array;

  it("is one channel of bytes, the size asked for", () => {
    expect(dirt.format).toBe(RedFormat);
    expect(dirt.type).toBe(UnsignedByteType);
    expect([dirt.image.width, dirt.image.height]).toEqual([256, 256]);
    expect(data).toHaveLength(256 * 256);
  });

  it("is the same every time for a seed, and different for another", () => {
    expect(Buffer.from(lensDirt(256, 7).image.data as Uint8Array).equals(Buffer.from(data))).toBe(true);
    expect(Buffer.from(lensDirt(256, 8).image.data as Uint8Array).equals(Buffer.from(data))).toBe(false);
  });

  it("is mostly clean glass", () => {
    expect(data.reduce((a, v) => a + v, 0) / data.length / 255).toBeLessThan(0.15);
  });

  it("has at least 20 specks, with soft edges", () => {
    expect(components(data, 256, 64)).toBeGreaterThanOrEqual(20);
    const lit = data.filter((v) => v > 0);
    expect(lit.filter((v) => v < 64).length / lit.length).toBeGreaterThan(0.5);
  });
});
