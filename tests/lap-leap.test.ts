import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { chapterStart, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import { dropAt, LAND, LEAP, passageAt } from "../src/lap/look/passage";
import { PATH } from "../src/lap/path";

const ids = lap.stops.map((s) => s.id) as StopId[];
const LINE = ids.indexOf(LEAP.to);
const past = (x: number) => chapterStart(LINE) + x / (TOTAL_SPAN - 1);
const [UP, DOWN] = [LEAP.at - LEAP.half, LEAP.at + LEAP.half];

describe("the leap, half way round the lap", () => {
  it("is near the middle of the lap", () => {
    expect(chapterStart(LINE)).toBeGreaterThan(0.38);
    expect(chapterStart(LINE)).toBeLessThan(0.62);
  });
  it("takes the car off the road at full speed, and puts it down again, only there", () => {
    for (let x = -0.7; x < 0.7; x += 0.004) {
      const p = passageAt(past(x));
      expect(p.lift, x.toFixed(3)).toBeGreaterThanOrEqual(0);
      if (x < UP || x > DOWN) expect([p.lift, p.climb]).toEqual([0, 0]);
      else expect(p.flood).toBeGreaterThan(0.5);
    }
    expect(passageAt(past(LEAP.at)).lift).toBeCloseTo(LEAP.high, 6);
    expect(passageAt(past(UP + 0.01)).climb).toBeGreaterThan(0.8);
    expect(passageAt(past(DOWN - 0.01)).climb).toBeLessThan(-0.8);
    for (const id of ids) if (id !== LEAP.to) expect(passageAt(chapterStart(ids.indexOf(id)) + LEAP.at / (TOTAL_SPAN - 1)).lift).toBe(0);
  });
  it("goes over the camera, which it never touches", () => {
    let [ahead, behind, over] = [false, false, false];
    for (let x = -0.69; x < 0.55; x += 0.002) {
      const { lift } = passageAt(past(x));
      const { pos } = PATH(past(x));
      const [px, y, z] = [pos[0], pos[1] - lift, pos[2]];
      if (z > 2.4) ahead = true;
      if (z < -2.4) behind = true;
      if (Math.abs(px) < 0.6 && Math.abs(z) < 1) over = true;
      // Under its floor with room for its wheels, or outside it altogether.
      const about = Math.abs(px) < 1.05 && Math.abs(z) < 2.5;
      if (about) expect(y < -0.12 || y > 1.12, `${x.toFixed(3)}: ${[px, y, z].map((v) => v.toFixed(2))}`).toBe(true);
      expect(pos[1]).toBeGreaterThan(0.1);
    }
    expect([ahead, behind, over]).toEqual([true, true, true]);
  });
  it("lands as a drop does, with everything that comes of it", () => {
    const at = (x: number) => dropAt(past(x));
    expect(at(DOWN).line).toBe(LINE);
    expect(at(DOWN).x).toBeCloseTo(LAND, 9);
    expect(at(DOWN - 0.05).x).toBeLessThan(LAND);
  });
});
