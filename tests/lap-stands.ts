import type { StopId } from "../src/lap/chapters";
import { beatAt, BEATS } from "../src/lap/chapters";

/** Where panel `b` of a stop stands in full, as the stop's local progress: a stop's first a little later than its
    middle, and its last a little sooner, clear of the ways in and out. Shared with the browser tests. */
export function standsAt(stop: StopId, b: number): number {
  const n = BEATS[stop];
  const first = stop === "pit-lane" ? 0.75 : 0.55;
  return beatAt(stop, b + (n < 3 ? 0.5 : b === 0 ? first : b === n - 1 ? 0.45 : 0.5));
}
