import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, chapterStart, globalT, screensAt, SPANS, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import { APART, DEPTH, dropAt, FLOATS, isDrop, isStay, kmh, LAND, passageAt, REACH, runAt } from "../src/lap/look/passage";
import { LOOKS, mixLook } from "../src/lap/set/sets";

const ids = lap.stops.map((s) => s.id) as StopId[];
const drives = ids.flatMap((id, i) => (i > 0 && !isDrop(id) && !isStay(id) ? [i] : []));
const drops = ids.flatMap((id, i) => (i > 0 && isDrop(id) ? [i] : []));
/** The lines the car moves over; it stays where it is at the others (lap-swings.test.ts). */
const moves = ids.flatMap((id, i) => (i > 0 && !isStay(id) ? [i] : []));
/** Those that end on the ground, and the one that ends in the air. */
const lands = drops.filter((i) => ids[i] !== FLOATS);
const floats = ids.indexOf(FLOATS);
/** Lap progress `x` screens past chapter line i. */
const past = (i: number, x: number) => chapterStart(i) + x / (TOTAL_SPAN - 1);
const ts = Array.from({ length: 20_001 }, (_, s) => s / 20_000);

describe("the drive from one section to the next", () => {
  it("drops into the first sector and the paddock, and drives into the pit lane and out to the finish", () => {
    expect(drops.map((i) => ids[i])).toEqual(["f1-simulator", "paddock"]);
    expect(drives.map((i) => ids[i])).toEqual(["pit-lane", "contact"]);
  });

  it("is at full speed on every line it moves over, the colour half turned, and a gantry over a car that drives", () => {
    for (const i of moves)
      for (const t of [chapterStart(i) - 1e-7, chapterStart(i) + 1e-7]) {
        const p = passageAt(t);
        expect(p, ids[i]).toMatchObject({ from: ids[i - 1], to: ids[i] });
        expect(p.flood).toBeCloseTo(1, 3);
        expect(p.turn).toBeCloseTo(0.5, 2);
        if (isDrop(ids[i])) expect(p.gate).toBeUndefined();
        else expect(Math.abs(p.gate!)).toBeLessThan(0.1);
        // What the paintwork reflects changes here: unseen, in the dark.
        expect(p.shade).toBeLessThan(0.2);
      }
  });

  it("stands still while any panel is read", () => {
    ids.forEach((id, i) => {
      for (let b = 0; b < BEATS[id]; b++) {
        const p = passageAt(globalT(i, (b + (b ? 0.45 : 0.55)) / BEATS[id]));
        expect([p.flood, p.push, p.gate], `${id} ${b}`).toEqual([0, 0, undefined]);
        const up = id === FLOATS;
        expect(p.sets).toEqual([{ id, y: 0, z: 0 }]);
        expect([p.ground, p.hole, p.air, p.free]).toEqual(up ? [0, 0, 1, 1] : [1, 0, 0, 0]);
        if (!up) expect(p.floor).toBe(0);
      }
    });
  });

  it("leaves one set behind and brings the next from ahead, both out of sight when they change", () => {
    for (const i of moves) {
      const { sets } = passageAt(chapterStart(i));
      expect(sets.map((s) => s.id)).toEqual([ids[i - 1], ids[i]]);
      for (const s of sets) expect(Math.hypot(s.y, s.z), `${ids[i]}: ${s.id}`).toBeGreaterThan(28);
      // The one left goes back along the road, or up; the next comes from ahead, or from below.
      if (isDrop(ids[i])) expect([Math.sign(sets[0].y), Math.sign(sets[1].y), sets[0].z, sets[1].z]).toEqual([1, -1, 0, 0]);
      else expect([Math.sign(sets[0].z), Math.sign(sets[1].z), sets[0].y, sets[1].y]).toEqual([-1, 1, 0, 0]);
    }
  });

  it("brings the gantry out of the haze and gives it back, never all at once", () => {
    const shown = (t: number) => passageAt(t).solid;
    let was = 0;
    for (const t of ts) {
      const now = shown(t);
      expect(Math.abs(now - was), `t = ${t}`).toBeLessThan(0.02);
      was = now;
    }
    for (const i of drives) {
      const line = chapterStart(i);
      expect(shown(line), ids[i]).toBe(1);
      // Gone before the car stands, on both sides: nothing is left to vanish.
      for (const side of [-1, 1]) {
        let t = line;
        while (passageAt(t).gate !== undefined) t += side * 1e-5;
        expect(shown(t - side * 1e-5), `${ids[i]} ${side}`).toBeLessThan(0.001);
      }
    }
  });

  it("only ever goes forward as the lap does, one stretch of road a line", () => {
    let last = -1e-9;
    for (const t of ts) {
      const run = runAt(t);
      expect(run).toBeGreaterThanOrEqual(last - 1e-6);
      last = run;
    }
    expect(runAt(1)).toBeCloseTo(APART * drives.length, 6);
  });

  it("pulls away, then brakes, and never lurches", () => {
    let was = passageAt(0);
    for (const t of ts) {
      const p = passageAt(t);
      expect(Math.abs(p.flood - was.flood), `t = ${t}`).toBeLessThan(0.02);
      expect(Math.abs(p.push - was.push), `t = ${t}`).toBeLessThan(0.04);
      was = p;
      if (isDrop(p.to) || isStay(p.to)) {
        expect(p.push).toBe(0);
        continue;
      }
      const i = ids.indexOf(p.to);
      const x = screensAt(t, i);
      if (p.flood > 0.02 && Math.abs(x) < REACH) expect(Math.sign(p.push), `t = ${t}`).toBe(Math.abs(x) < 1e-3 ? Math.sign(p.push) : -Math.sign(x));
    }
  });

  describe("a drop", () => {
    it("opens the floor before it lets go, and is on the next one when it lands", () => {
      for (const i of lands) {
        // Still on the ground: the floor may only go once nothing has moved, or the car would sink through it.
        for (let x = -REACH; x < LAND; x += 0.002) {
          const p = passageAt(past(i, x));
          const [from, to] = p.sets.length === 2 ? p.sets : [p.sets[0], undefined];
          if (from.id === ids[i - 1] && from.y > 0.05 && x < 0) expect(p.ground, `${ids[i]} ${x.toFixed(3)}`).toBe(0);
          // The next floor is where the next set is, below the car, and never through it.
          if (to && x > 0) expect(p.floor).toBeCloseTo(to.y, 9);
          expect(p.floor).toBeLessThanOrEqual(0);
        }
        const p = passageAt(past(i, LAND));
        expect(p.sets[1]).toMatchObject({ id: ids[i], z: 0 });
        expect(p.sets[1].y).toBeCloseTo(0, 6);
        expect(p.ground).toBe(1);
        expect(p.air).toBeCloseTo(0, 9);
      }
    });

    it("gathers speed as it falls, and lands at full tilt", () => {
      for (const i of lands) {
        let last = 0;
        for (let x = -0.7; x < LAND; x += 0.005) {
          const { flood } = passageAt(past(i, x));
          expect(flood).toBeGreaterThanOrEqual(last - 1e-9);
          last = flood;
        }
        expect(last).toBe(1);
        expect(passageAt(past(i, LAND + 0.15)).flood).toBe(0);
      }
    });

    it("falls all the way, never back up", () => {
      for (const i of drops) {
        let last = 0;
        for (let x = -0.69; x <= 0.69; x += 0.005) {
          const y = passageAt(past(i, x)).sets[0].y;
          expect(y).toBeGreaterThanOrEqual(last - 1e-9);
          expect(Math.abs(y - last), `${x}`).toBeLessThan(0.75);
          last = y;
        }
        expect(last).toBeCloseTo(DEPTH, 6);
      }
    });

    it("shows the speed a fall from there reaches, and a drive its own", () => {
      // v = √(2 g h).
      expect(kmh(passageAt(chapterStart(drops[0])))).toBeCloseTo(Math.sqrt(2 * 9.81 * DEPTH) * 3.6, 0);
      expect(kmh(passageAt(chapterStart(drives[0])))).toBeCloseTo(312, 0);
      expect(kmh(passageAt(0))).toBe(0);
    });

    it("the colour comes up from below, for long enough to be seen, and has filled the air before the floor is there", () => {
      const at = (x: number) => passageAt(past(drops[0], x)).rises!;
      expect([at(-0.45), at(0.25)]).toEqual([0, 1]);
      // Between a fifth and four fifths of the way up for a quarter of a screen of scroll.
      expect([at(-0.2) > 0.2, at(0.05) < 0.8]).toEqual([true, true]);
      expect(passageAt(chapterStart(drives[0])).rises).toBeUndefined();
    });
  });

  describe("the paddock, where the car floats", () => {
    const at = (x: number) => passageAt(past(floats, x));

    it("slows in the air until it floats, with no ground under it all the while", () => {
      expect(ids[floats]).toBe("paddock");
      let was = at(0);
      for (let x = 0.005; x <= SPANS.paddock - 0.88; x += 0.005) {
        const p = at(x);
        expect(p.ground, x.toFixed(3)).toBe(0);
        // It slows all the way down to it.
        expect(p.flood).toBeLessThanOrEqual(was.flood + 1e-9);
        expect(p.free).toBeGreaterThanOrEqual(was.free - 1e-9);
        expect(p.air).toBeCloseTo(1, 9);
        was = p;
      }
      expect(was).toMatchObject({ flood: 0, free: 1 });
    });

    it("lands nowhere there: no bounce, no spray and no thud", () => {
      for (const i of lands) expect(dropAt(past(i, 0.1)).line).toBe(i);
      expect(dropAt(past(floats, 0.1)).line).toBeUndefined();
    });

    it("has the ground come up softly to its wheels as it pulls away", () => {
      const line = floats + 1;
      let was = passageAt(past(line, -1));
      expect(was.ground).toBe(0);
      for (let x = -1; x < -0.45; x += 0.002) {
        const p = passageAt(past(line, x));
        expect(p.floor).toBeGreaterThanOrEqual(was.floor - 1e-9);
        expect(p.floor - was.floor).toBeLessThan(0.03);
        expect(p.ground).toBeGreaterThanOrEqual(was.ground - 1e-9);
        for (const s of p.sets) expect(s.y).toBe(0);
        was = p;
      }
      expect(was).toMatchObject({ ground: 1, floor: 0, air: 0, free: 0 });
      // Still at a crawl for a car like this, and not yet under the gantry.
      expect(kmh(was)).toBeLessThan(110);
      expect(was.solid).toBeLessThan(0.02);
    });
  });

  it("joins chapters of different hues, and blends all of a look between them", () => {
    for (let i = 1; i < ids.length; i++) {
      const [a, b] = [LOOKS[ids[i - 1]], LOOKS[ids[i]]];
      expect(Math.hypot(a.hue[0] - b.hue[0], a.hue[1] - b.hue[1], a.hue[2] - b.hue[2]), `${ids[i - 1]} → ${ids[i]}`).toBeGreaterThan(0.1);
      const m = mixLook(a, b, 0.5);
      expect(m.hue[0]).toBeCloseTo((a.hue[0] + b.hue[0]) / 2, 9);
      expect(m.rig.key.power).toBeCloseTo((a.rig.key.power + b.rig.key.power) / 2, 9);
      // What can't be halfway changes on the line, in the gantry's shadow.
      expect(mixLook(a, b, 0.49).studio).toBe(a.studio);
      expect(m.studio).toBe(b.studio);
    }
  });
});
