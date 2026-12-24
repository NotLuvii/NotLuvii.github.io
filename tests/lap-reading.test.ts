import { describe, expect, it } from "vitest";
import { BEATS, SPANS } from "../src/lap/chapters";
import { READING } from "../src/lap/screens";
import { beside } from "../src/lap/set/sets";

describe("a sector's recording", () => {
  it.each(Object.keys(READING) as (keyof typeof READING)[])("%s: has shown its last picture before its screen starts to leave", (stop) => {
    const share = SPANS[stop] / BEATS[stop];
    const end = READING[stop][1] * SPANS[stop];
    expect(beside(end, share)).toBeGreaterThan(0.999);
    expect(beside(end + 0.05, share)).toBeGreaterThan(0.99);
  });
});
