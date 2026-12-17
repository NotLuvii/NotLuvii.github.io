import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { globalT } from "../src/lap/chapters";
import { WARP } from "../src/lap/look/warp";
import { cutoffAt, midiHz, moodAt, MOODS, speedLift } from "../src/lap/sound/mix";

describe("the music's mood along the lap", () => {
  it("each chapter's middle has its own mood", () => {
    lap.stops.forEach(({ id }, i) => expect(moodAt(globalT(i, 0.5)), id).toEqual(MOODS[id]));
  });

  it("the cutoff has no step at a chapter line", () => {
    let prev = cutoffAt(0, 0);
    for (let k = 1; k <= 2000; k++) {
      const c = cutoffAt(k / 2000, 0);
      expect(Math.max(c / prev, prev / c), `t=${k / 2000}`).toBeLessThanOrEqual(1.06);
      prev = c;
    }
  });

  it("speed opens the filter, up to four times, capped at 12 kHz", () => {
    expect(speedLift(0)).toBe(1);
    expect(speedLift(WARP.fullSpeed)).toBe(4);
    expect(speedLift(-WARP.fullSpeed)).toBe(4);
    expect(speedLift(10 * WARP.fullSpeed)).toBe(4);
    expect(cutoffAt(globalT(6, 0.5), WARP.fullSpeed)).toBe(12000);
    expect(cutoffAt(globalT(3, 0.5), 0)).toBeCloseTo(550, 6);
  });

  it("midi 69 is 440 Hz, and an octave doubles it", () => {
    expect(midiHz(69)).toBe(440);
    expect(midiHz(81)).toBeCloseTo(880, 9);
  });

  it("the lap goes from A minor at the grid to A major at the finish", () => {
    expect(MOODS.grid.chord).toEqual([45, 52, 60, 64]);
    expect(MOODS.contact.chord).toEqual([45, 52, 61, 64]);
    expect(Object.values(MOODS).every((m) => m.chord.length === 4)).toBe(true);
  });
});
