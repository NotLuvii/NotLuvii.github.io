import { describe, expect, it } from "vitest";
import { lap, pit } from "../src/content";
import { beatAt, BEATS, chapterAt, chapterStart, globalT, isName, SPANS, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import type { Vec3 } from "../src/lap/keyframes";
import { isStay, LEAP, passageAt } from "../src/lap/look/passage";
import { KEYFRAMES, LINES, PATH, PIT } from "../src/lap/path";
import { LIGHTS_AT } from "../src/lap/set/launch";
import { carAt } from "../src/lap/set/sets";

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(...a);
const degrees = (a: Vec3, b: Vec3) => (Math.acos(Math.min(1, Math.max(-1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))))) * 180) / Math.PI;
const stops = lap.stops.map((s) => s.id) as StopId[];
const ts = Array.from({ length: 4001 }, (_, i) => i / 4000);
/** Between two sectors the camera goes into the car, and comes out of it: `screens` from such a line. */
const diving = (t: number, screens = 0.72) => stops.some((s, i) => i > 0 && isStay(s) && Math.abs(t - chapterStart(i)) * (TOTAL_SPAN - 1) < screens);

/** And half way round it turns to look ahead of the car, which leaps over it (lap-leap.test.ts). */
const leaping = (t: number) => {
  const x = (t - chapterStart(stops.indexOf(LEAP.to))) * (TOTAL_SPAN - 1);
  return x > -0.72 && x < 0.35;
};

describe("the camera path", () => {
  it("has its keyframes sorted, with distinct times from 0 to 1, at least three a stop", () => {
    expect(KEYFRAMES[0].at).toBe(0);
    expect(KEYFRAMES[KEYFRAMES.length - 1].at).toBe(1);
    for (let i = 1; i < KEYFRAMES.length; i++) expect(KEYFRAMES[i].at).toBeGreaterThan(KEYFRAMES[i - 1].at);
    stops.forEach((s, i) => expect(KEYFRAMES.filter((k) => chapterAt(k.at).index === i).length, s).toBeGreaterThanOrEqual(3));
  });

  it("has a shot for every project", () => {
    expect(PIT).toHaveLength(pit.length);
  });

  it("stays above the floor, and focuses on something", () => {
    for (const t of ts) {
      const p = PATH(t);
      expect(p.pos[1], `t = ${t}`).toBeGreaterThan(0.25);
      expect(p.focus, `t = ${t}`).toBeGreaterThan(diving(t) ? 0.4 : 0.5);
      expect(p.focus, `t = ${t}`).toBeLessThan(40);
      expect(p.fov, `t = ${t}`).toBeGreaterThan(14);
      expect(p.fov, `t = ${t}`).toBeLessThan(64);
    }
  });

  it("never drives through the car where it can be seen, but for the ways into it", () => {
    for (const t of ts.filter((t) => !diving(t))) {
      const { index, local } = chapterAt(t);
      const car = carAt(stops[index], local, 0);
      const [x, y, z] = sub(PATH(t).pos, car.at);
      // The first sector's part is the cockpit: there the camera has the driver's own eyes.
      if (stops[index] === "f1-simulator" && local >= 1 / 3 && local < 2 / 3) continue;
      if (passageAt(t).lift > 0) continue;
      const inside = car.open < 0.05 && Math.abs(x) < 0.95 && Math.abs(z) < 2.3 && y < (z > 1 ? 0.7 : 1);
      expect(inside, `${stops[index]} at ${local.toFixed(3)}`).toBe(false);
    }
  });

  it("is one shot: it never cuts, and never whips, but where it swings", () => {
    for (let i = 1; i < ts.length; i++) {
      if (LINES.some((l) => l.at > ts[i - 1] && l.at <= ts[i])) continue;
      const [a, b] = [PATH(ts[i - 1]), PATH(ts[i])];
      // Further off, the same move is a longer way: as in the paddock, and to the whole car.
      expect(len(sub(b.pos, a.pos)), `moves at t = ${ts[i]}`).toBeLessThan(leaping(ts[i]) ? 0.4 : stops[chapterAt(ts[i]).index] === "paddock" ? 0.24 : Math.max(0.16, 0.035 * len(b.pos)));
      expect(degrees(sub(a.look, a.pos), sub(b.look, b.pos)), `turns at t = ${ts[i]}`).toBeLessThan(diving(ts[i], 0.9) ? 4.5 : leaping(ts[i]) ? 2.8 : 2.1);
    }
  });

  it("goes out to the whole car without it shrinking and growing again on the way", () => {
    for (const [stop, out, there] of [["lap-delta", 0.45, 1.3], ["vehicle-counter", 0.46, 1.3]] as const) {
      const shows = Array.from({ length: 80 }, (_, k) => {
        const { pos, look, fov } = PATH(globalT(stops.indexOf(stop), (out + ((there - out) * k) / 79) / SPANS[stop]));
        return len(sub(look, pos)) * Math.tan((fov * Math.PI) / 360);
      });
      const most = Math.max(...shows);
      expect(most / shows[79], stop).toBeLessThan(1.08);
    }
  });

  it("walks round the car in the paddock in one smooth move: faster to the middle of it, then slower, and never jerks", () => {
    const i = stops.indexOf("paddock");
    const speed = (b: number) => len(sub(PATH(globalT(i, (b + 0.51) / BEATS.paddock)).pos, PATH(globalT(i, (b + 0.49) / BEATS.paddock)).pos));
    const steps = Array.from({ length: 36 }, (_, k) => speed(1.15 + 0.02 * k));
    const top = Math.max(...steps);
    steps.slice(1).forEach((v, k) => expect(Math.abs(v - steps[k]) / top, `${(1.17 + 0.02 * k).toFixed(2)}`).toBeLessThan(0.3));
  });

  it("keeps the car in the middle of the frame as it drives from one section to the next", () => {
    for (let i = 1; i < stops.length; i++) {
      const p = PATH(chapterStart(i));
      expect(Math.abs(p.shift), stops[i]).toBeLessThan(0.05);
      if (!isStay(stops[i]) && stops[i] !== LEAP.to) expect(degrees(sub(p.look, p.pos), sub([0, 0.5, 0], p.pos)), stops[i]).toBeLessThan(8);
    }
  });

  it("has the car face the start lights: it is seen from behind them on the grid and at the finish, and goes away from the words", () => {
    for (const t of [0, 0.02, 1]) {
      const { pos, look } = PATH(t);
      expect(pos[2], `${t}`).toBeLessThan(-3);
      expect(look[2], `${t}`).toBeGreaterThan(0);
      // Forwards is to the right in the picture: the camera stands to the car's right.
      expect(pos[0], `${t}`).toBeLessThan(-2);
    }
  });

  it("goes in by the side pod's inlet, and out where the exhaust goes, then round to the whole car", () => {
    const at = (x: number) => PATH(chapterStart(stops.indexOf("vehicle-counter")) + x / (TOTAL_SPAN - 1));
    const [before, middle, out, back] = [at(-0.23), at(0), at(0.14), at(0.86)];
    // In front of the inlet, inside the pod, and out over its top, each further back along the car than the last.
    expect(before.pos[2]).toBeGreaterThan(0.42);
    expect(middle.pos[2]).toBeLessThan(0);
    expect(out.pos[2]).toBeLessThan(-0.9);
    for (let x = -0.3; x < 0.28; x += 0.02) expect(at(x + 0.02).pos[2], `${x}`).toBeLessThan(at(x).pos[2]);
    // It never backs out: until it is clear of the car it looks the way it goes.
    for (let x = -0.3; x < 0.28; x += 0.02) expect(at(x).look[2], `${x}`).toBeLessThan(at(x).pos[2]);
    expect(degrees(sub(back.look, back.pos), sub([0, 0.3, 0], back.pos)), "a little under it, where its name goes").toBeLessThan(10);
  });

  it("stands still while the finish counts its lights and the car leaves", () => {
    const at = PATH(chapterStart(6) + LIGHTS_AT / (TOTAL_SPAN - 1));
    for (const t of ts.filter((t) => t > chapterStart(6) + LIGHTS_AT / (TOTAL_SPAN - 1))) {
      expect(len(sub(PATH(t).pos, at.pos)), `t = ${t}`).toBeLessThan(0.02);
      expect(len(sub(PATH(t).look, at.look)), `t = ${t}`).toBeLessThan(0.02);
    }
  });

  it("keeps the car in the middle for the projects, and leaves a side of the frame for the words elsewhere", () => {
    stops.forEach((id, i) => {
      for (let b = 0; b < BEATS[id]; b++) {
        const { shift } = PATH(globalT(i, beatAt(id, b + 0.5)));
        if (id === "paddock" && b === BEATS[id] - 1) expect(Math.abs(shift), "skills").toBeLessThan(0.1);
        // A project's name is under the whole of the car, and its part has the middle of the picture, or nearly.
        else if (isName(id, b)) expect(Math.abs(shift), id).toBeLessThan(0.1);
        else if (LINES.some((l) => l.stop === i)) expect(shift, `${id} ${b}`).toBeGreaterThan(0.1);
        else expect(Math.abs(shift), `${id} ${b}`).toBeGreaterThan(0.6);
      }
    });
  });
});
