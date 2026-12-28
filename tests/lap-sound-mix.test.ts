import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { globalT } from "../src/lap/chapters";
import { WARP } from "../src/lap/look/warp";
import { CUTOFFS, restAt, SONG_TOP, songCutoffAt, speedLift } from "../src/lap/sound/mix";

describe("the music's filter along the lap", () => {
  it("each chapter's middle has its own", () => {
    lap.stops.forEach(({ id }, i) => expect(restAt(globalT(i, 0.5)), id).toBeCloseTo(CUTOFFS[id], 6));
  });

  it("has no step at a chapter line", () => {
    let prev = restAt(0);
    for (let k = 1; k <= 2000; k++) {
      const c = restAt(k / 2000);
      expect(Math.max(c / prev, prev / c), `t=${k / 2000}`).toBeLessThanOrEqual(1.06);
      prev = c;
    }
  });

  it("opens with speed, up to four times", () => {
    expect(speedLift(0)).toBe(1);
    expect(speedLift(WARP.fullSpeed)).toBe(4);
    expect(speedLift(-WARP.fullSpeed)).toBe(4);
    expect(speedLift(10 * WARP.fullSpeed)).toBe(4);
    // The song, half as far, and never past muffled.
    expect(songCutoffAt(globalT(3, 0.5), 0)).toBeCloseTo(550, 6);
    expect(songCutoffAt(globalT(3, 0.5), WARP.fullSpeed)).toBeCloseTo(1100, 6);
    expect(songCutoffAt(globalT(6, 0.5), WARP.fullSpeed)).toBe(SONG_TOP);
  });
});
