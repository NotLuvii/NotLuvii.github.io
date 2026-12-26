import { describe, expect, it } from "vitest";
import { lap, pit } from "../src/content";
import { beatAt, chapterStart, globalT, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import type { Vec3 } from "../src/lap/keyframes";
import { isDrop, isStay, passageAt } from "../src/lap/look/passage";
import { LINES, PATH } from "../src/lap/path";
import { blend, createSwings, SWING, turnBetween } from "../src/lap/swings";

const ids = lap.stops.map((s) => s.id) as StopId[];
const LANE = ids.indexOf("pit-lane");
const SECTORS: StopId[] = ["f1-simulator", "lap-delta", "vehicle-counter"];
const at = (id: StopId, screens: number) => chapterStart(ids.indexOf(id)) + screens / (TOTAL_SPAN - 1);
const line = (id: StopId, b: number) => globalT(ids.indexOf(id), beatAt(id, b));
const sub = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe("the car stays where it landed, through the sectors", () => {
  it("drops into the first of them only; the next two change round it", () => {
    expect(ids.filter(isDrop)).toEqual(["f1-simulator", "paddock"]);
    expect(ids.filter(isStay)).toEqual(["lap-delta", "vehicle-counter"]);
    for (const id of ["lap-delta", "vehicle-counter"] as const)
      for (let x = -0.9; x < 0.9; x += 0.01) {
        const p = passageAt(at(id, x));
        expect([p.flood, p.push, p.air, p.floor, p.ground, p.hole, p.lag], `${id} ${x}`).toEqual([0, 0, 0, 0, 1, 0, 0]);
        // One set at a time, about the same car.
        expect(p.sets).toEqual([{ id: x < 0 ? ids[ids.indexOf(id) - 1] : id, y: 0, z: 0 }]);
      }
  });

  it("changes the colour while the camera is in the dark of the car, and goes in and out of it", () => {
    for (const id of ["lap-delta", "vehicle-counter"] as const) {
      const p = passageAt(at(id, 0));
      expect(p.turn).toBeCloseTo(0.5, 2);
      expect(p.shade).toBeLessThan(0.2);
      expect([passageAt(at(id, -0.12)).turn, passageAt(at(id, 0.12)).turn]).toEqual([0, 1]);
      const [x, y, z] = PATH(at(id, 0)).pos;
      expect(Math.abs(x) < 0.7 && y < 0.62 && Math.abs(z) < 1.9, `${id}: ${[x, y, z]}`).toBe(true);
      for (const far of [-0.75, 0.7]) expect(sub(PATH(at(id, far)).pos, [x, y, z])).toBeGreaterThan(0.9);
    }
  });
});

describe("the camera's swings", () => {
  it("has one at each step of a sector: round the car to its part, then along it", () => {
    // And in the pit lane from each project's name to its part, and on to the next; and to the first, after the leap.
    expect(LINES.filter((l) => l.stop !== LANE)).toHaveLength(6);
    expect(LINES.filter((l) => l.stop === LANE)).toHaveLength(2 * pit.length);
    pit.forEach((_, k) => {
      const [a, b] = [-1e-6, 1e-6].map((d) => PATH(line("pit-lane", 2 * k + 1) + d));
      expect(Math.abs(turnBetween(a.pos, b.pos)), pit[k].title).toBeGreaterThan(35);
      expect(sub(b.pos, b.look)).toBeLessThan(0.55 * sub(a.pos, a.look));
    });
    SECTORS.forEach((id, i) => {
      expect(LINES[2 * i].at).toBeCloseTo(line(id, 1), 9);
      expect(LINES[2 * i + 1].at).toBeCloseTo(line(id, 2), 9);
      // The first goes a good way round the car, and comes much closer.
      const [a, b] = [PATH(line(id, 1) - 1e-6), PATH(line(id, 1) + 1e-6)];
      expect(Math.abs(turnBetween(a.pos, b.pos)), id).toBeGreaterThan(55);
      expect(sub(b.pos, b.look)).toBeLessThan(0.55 * sub(a.pos, a.look));
    });
  });

  it("takes no more than half a second", () => {
    expect(SWING).toBeLessThanOrEqual(0.5);
    const s = createSwings();
    const t = line("f1-simulator", 1);
    s.step(t - 0.004, t - 0.004, 0, true);
    let n = 0;
    s.step(t + 0.004, t - 0.004, 1 / 60, false);
    expect(s.busy).toBe(true);
    while (s.busy && n < 100) (s.step(t + 0.004, t - 0.003, 1 / 60, false), n++);
    expect(n / 60).toBeLessThanOrEqual(0.5);
    expect(s.pose).toEqual(PATH(s.seen));
  });

  it("goes as soon as the scroll is over the line, though the lap is still behind it", () => {
    const s = createSwings();
    const t = line("lap-delta", 1);
    s.step(t - 0.01, t - 0.01, 0, true);
    s.step(t - 0.0001, t - 0.009, 0.016, false);
    expect(s.busy).toBe(false);
    s.step(t + 0.0001, t - 0.009, 0.016, false);
    expect(s.busy).toBe(true);
    // The words and the shot are the next ones' at once.
    expect(s.seen).toBeGreaterThanOrEqual(t);
    expect(s.zone).toBe(3);
  });

  it("waits for the car to land, however far ahead the scroll is", () => {
    const s = createSwings();
    s.step(0, 0, 0, true);
    s.step(at("f1-simulator", 2), at("f1-simulator", 0.2), 0.016, false);
    expect([s.zone, s.busy]).toEqual([0, false]);
    s.step(at("f1-simulator", 2), at("f1-simulator", 0.6), 0.016, false);
    expect([s.zone, s.busy]).toEqual([1, true]);
  });

  it("swings back the way it came, and starts from wherever it is", () => {
    const s = createSwings();
    const t = line("vehicle-counter", 1);
    s.step(t - 0.004, t - 0.004, 0, true);
    s.step(t + 0.002, t - 0.004, 0.1, false);
    s.step(t + 0.002, t - 0.003, 0.1, false);
    const was = s.pose;
    s.step(t - 0.002, t - 0.003, 0.0001, false);
    expect(s.zone).toBe(4);
    expect(sub(s.pose.pos, was.pos)).toBeLessThan(0.05);
  });

  it("a jump lands without one", () => {
    const s = createSwings();
    s.step(0, 0, 0, true);
    s.step(line("lap-delta", 2) + 0.001, line("lap-delta", 2) + 0.001, 0.016, true);
    expect([s.zone, s.busy]).toEqual([4, false]);
    expect(s.pose).toEqual(PATH(line("lap-delta", 2) + 0.001));
  });

  it("goes round the car, never through it", () => {
    for (const { at: t } of LINES)
      for (const [a, b] of [[t - 1e-6, t + 1e-6], [t + 1e-6, t - 1e-6]])
        for (let k = 0; k <= 1; k += 0.02) {
          const [x, y, z] = blend(PATH(a), PATH(b), k).pos;
          // The first part is the cockpit: the camera ends in its seat, having come down into it over the nose.
          if (Math.abs(x) < 0.24 && y > 0.6 && z > -0.13 && z < 1.4) continue;
          // The tub and its pods, the airbox, the wings, the wheels.
          const inside =
            (Math.abs(x) < 0.69 && y < 0.66 && z > -1.5 && z < 1.9) || (Math.abs(x) < 0.27 && y < 0.95 && z > -1.66 && z < -0.13) || (Math.abs(x) < 0.5 && y < 0.83 && z < -1.5 && z > -2.1) || (Math.abs(x) < 0.88 && y < 0.62 && Math.abs(Math.abs(z) - 1.55) < 0.32);
          expect(inside, `line ${t.toFixed(4)}, ${k.toFixed(2)}: ${[x, y, z].map((v) => v.toFixed(2))}`).toBe(false);
        }
  });
});
