import { describe, expect, it } from "vitest";
import { travel } from "../src/lap/glide";

describe("words that travel", () => {
  it("start exactly where they were, at the size they were, whatever the leading", () => {
    // 96px type in lines of 88, going to 16px type in lines of 22.
    const [was, is] = [{ left: 48, top: 580, height: 88 }, { left: 700, top: 200, height: 22 }];
    const [x, y, k] = travel(was, is, 6).match(/-?[\d.]+/g)!.map(Number);
    expect(k).toBe(6);
    expect(is.left + x).toBeCloseTo(was.left, 1);
    expect(is.top + y + (is.height * k) / 2).toBeCloseTo(was.top + was.height / 2, 1);
  });
});
