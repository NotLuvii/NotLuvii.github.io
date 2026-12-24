import { describe, expect, it } from "vitest";
import { BEATS, SPANS } from "../src/lap/chapters";
import { READING } from "../src/lap/screens";
import { beside } from "../src/lap/set/sets";

describe("a sector's recording", () => {
  it.each(Object.keys(READING) as (keyof typeof READING)[])("%s: has shown its last picture before its screen starts to leave", (stop) => {
    const share = SPANS[stop] / BEATS[stop];
    const end = READING[stop][1] * SPANS[stop];
    const start = READING[stop][0] * SPANS[stop];
    // It starts once the camera has swung to its part, and the screen is down.
    expect(start).toBeGreaterThan(share);
    for (const x of [start, end, end + 0.05]) expect(beside(x, SPANS[stop] - x, share), `${x}`).toBeGreaterThan(0.99);
  });
});
