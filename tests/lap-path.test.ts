import { describe, expect, it } from "vitest";
import { lap, pit } from "../src/content";
import { BEATS, chapterAt, chapterStart, globalT, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import type { Vec3 } from "../src/lap/keyframes";
import { isStay } from "../src/lap/look/passage";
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
      expect(p.fov, `t = ${t}`).toBeGreaterThan(24);
      expect(p.fov, `t = ${t}`).toBeLessThan(64);
    }
  });

  it("never drives through the car where it can be seen, but for the ways into it", () => {
    for (const t of ts.filter((t) => !diving(t))) {
      const { index, local } = chapterAt(t);
      const car = carAt(stops[index], local, 0);
      const [x, y, z] = sub(PATH(t).pos, car.at);
      const inside = car.open < 0.05 && Math.abs(x) < 0.95 && Math.abs(z) < 2.3 && y < (z > 1 ? 0.7 : 1);
      expect(inside, `${stops[index]} at ${local.toFixed(3)}`).toBe(false);
    }
  });

  it("is one shot: it never cuts, and never whips, but where it swings", () => {
    for (let i = 1; i < ts.length; i++) {
      if (LINES.some((l) => l.at > ts[i - 1] && l.at <= ts[i])) continue;
      const [a, b] = [PATH(ts[i - 1]), PATH(ts[i])];
      expect(len(sub(b.pos, a.pos)), `moves at t = ${ts[i]}`).toBeLessThan(0.16);
      expect(degrees(sub(a.look, a.pos), sub(b.look, b.pos)), `turns at t = ${ts[i]}`).toBeLessThan(diving(ts[i]) ? 3.5 : 2.1);
    }
  });

  it("keeps the car in the middle of the frame as it drives from one section to the next", () => {
    for (let i = 1; i < stops.length; i++) {
      const p = PATH(chapterStart(i));
      expect(Math.abs(p.shift), stops[i]).toBeLessThan(0.05);
      if (!isStay(stops[i])) expect(degrees(sub(p.look, p.pos), sub([0, 0.5, 0], p.pos)), stops[i]).toBeLessThan(8);
    }
  });

  it("stands still while the finish counts its lights and the car leaves", () => {
    const at = PATH(chapterStart(6) + LIGHTS_AT / (TOTAL_SPAN - 1));
    for (const t of ts.filter((t) => t > chapterStart(6) + LIGHTS_AT / (TOTAL_SPAN - 1))) {
      expect(len(sub(PATH(t).pos, at.pos)), `t = ${t}`).toBeLessThan(0.02);
      expect(len(sub(PATH(t).look, at.look)), `t = ${t}`).toBeLessThan(0.02);
    }
  });

  it("leaves a side of the frame for every panel's words, and the middle for the skills", () => {
    stops.forEach((id, i) => {
      for (let b = 0; b < BEATS[id]; b++) {
        const { shift } = PATH(globalT(i, (b + 0.5) / BEATS[id]));
        if (id === "paddock" && b === BEATS[id] - 1) expect(Math.abs(shift), "skills").toBeLessThan(0.1);
        // A tool's name is under the whole of the car.
        else if (b === 0 && LINES.some((l) => l.stop === i)) expect(Math.abs(shift), id).toBeLessThan(0.1);
        else expect(Math.abs(shift), `${id} ${b}`).toBeGreaterThan(0.6);
      }
    });
  });
});
