import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { chapterStart, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import { catchAt, LEAP, passageAt, touchAt } from "../src/lap/look/passage";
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
  it("takes the car up at full speed, and lets it down again, only there", () => {
    for (let x = -0.7; x < 0.7; x += 0.004) {
      const p = passageAt(past(x));
      expect(p.lift, x.toFixed(3)).toBeGreaterThanOrEqual(0);
      if (x < UP || x > DOWN) expect([p.lift, p.climb]).toEqual([0, 0]);
      else expect(p.flood).toBeGreaterThan(0.5);
    }
    expect(passageAt(past(LEAP.at)).lift).toBeCloseTo(LEAP.high, 6);
    const climbs = Array.from({ length: 101 }, (_, i) => passageAt(past(UP + (i / 100) * (DOWN - UP))).climb);
    expect(Math.max(...climbs)).toBeGreaterThan(0.95);
    expect(Math.min(...climbs)).toBeLessThan(-0.95);
    // There is no road to jump off: it eases up. It comes down on one as anything falls, fastest at the last.
    for (const at of [0, 1]) expect(Math.abs(climbs.at(at)!)).toBeLessThan(0.2);
    expect(climbs.at(-2)!).toBeLessThan(-0.9);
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
  it("lands on the pit lane, whose ground has come up under it by then", () => {
    let was = passageAt(past(-0.7));
    for (let x = -0.7; x < 0.9; x += 0.005) {
      const p = passageAt(past(x));
      if (x < UP) expect([p.ground, p.air, p.free]).toEqual([0, 1, 1]);
      if (x >= DOWN) expect(p).toMatchObject({ ground: 1, floor: 0, air: 0, free: 0, lift: 0 });
      // It only rises, and never to the wheels before they are down.
      expect(p.floor && p.floor - was.floor).toBeLessThan(0.1);
      if (was.ground > 0) expect(p.floor).toBeGreaterThanOrEqual(was.floor);
      expect(p.lift - p.floor >= 0).toBe(true);
      // The camera, low on the road, is never under it.
      if (p.ground > 0) expect(PATH(past(x)).pos[1]).toBeGreaterThan(p.floor + 0.1);
      was = p;
    }
    expect(touchAt(past(DOWN - 0.01))).toMatchObject({ line: LINE });
    expect(touchAt(past(DOWN - 0.01)).x).toBeLessThan(0);
    expect(touchAt(past(DOWN + 0.01)).x).toBeGreaterThan(0);
    // On its suspension, and not as it is caught in the air.
    for (let x = -0.6; x < 0.6; x += 0.05) expect(catchAt(past(x)).line).toBeUndefined();
  });
});
