import { describe, expect, it } from "vitest";
import { pit } from "../src/content";
import { BEATS, panelFrom, SPANS } from "../src/lap/chapters";
import { pitRead, READING } from "../src/lap/screens";
import { beside, lowered } from "../src/lap/set/sets";

describe("a pit lane project's recording", () => {
  it.each(pit.map((p, k) => [p.title, k] as const))("%s: plays while its screen is down, and shows its last picture for a moment", (_, k) => {
    const [name, part, end] = [0, 1, 2].map((b) => panelFrom("pit-lane", 2 * k + b));
    const [from, to] = pitRead(k).map((l) => l * SPANS["pit-lane"]);
    expect(from).toBeGreaterThan(part);
    // As build.ts hangs it.
    for (const x of [from, to, to + 0.05]) expect(beside(x - name, end - x + 0.5, part - name) * lowered(x, SPANS["pit-lane"] - x), `${x}`).toBeGreaterThan(0.99);
  });
});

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
