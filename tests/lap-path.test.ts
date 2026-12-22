import { describe, expect, it } from "vitest";
import { lap, more } from "../src/content";
import { BEATS, chapterAt, chapterStart, globalT, type StopId } from "../src/lap/chapters";
import type { Vec3 } from "../src/lap/keyframes";
import { passageAt } from "../src/lap/look/passage";
import { KEYFRAMES, PATH, PIT } from "../src/lap/path";
import { carAt } from "../src/lap/set/sets";

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(...a);
const degrees = (a: Vec3, b: Vec3) => (Math.acos(Math.min(1, Math.max(-1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))))) * 180) / Math.PI;
const stops = lap.stops.map((s) => s.id) as StopId[];
const ts = Array.from({ length: 4001 }, (_, i) => i / 4000);

describe("the camera path", () => {
  it("has its keyframes sorted, with distinct times from 0 to 1, at least three a stop", () => {
    expect(KEYFRAMES[0].at).toBe(0);
    expect(KEYFRAMES[KEYFRAMES.length - 1].at).toBe(1);
    for (let i = 1; i < KEYFRAMES.length; i++) expect(KEYFRAMES[i].at).toBeGreaterThan(KEYFRAMES[i - 1].at);
    stops.forEach((s, i) => expect(KEYFRAMES.filter((k) => chapterAt(k.at).index === i).length, s).toBeGreaterThanOrEqual(3));
  });

  it("has a shot for every project", () => {
    expect(PIT).toHaveLength(more.length);
  });

  it("stays above the floor, and focuses on something", () => {
    for (const t of ts) {
      const p = PATH(t);
      expect(p.pos[1], `t = ${t}`).toBeGreaterThan(0.25);
      expect(p.focus, `t = ${t}`).toBeGreaterThan(0.5);
      expect(p.focus, `t = ${t}`).toBeLessThan(40);
      expect(p.fov, `t = ${t}`).toBeGreaterThan(24);
      expect(p.fov, `t = ${t}`).toBeLessThan(64);
    }
  });

  it("never drives through the car where it can be seen", () => {
    for (const t of ts) {
      if (passageAt(t).flood > 0.75) continue;
      const { index, local } = chapterAt(t);
      const car = carAt(stops[index], local, 0);
      // Its nose is low: the grid's camera passes over it as the car leaves.
      const [x, y, z] = sub(PATH(t).pos, car.at);
      const inside = car.open < 0.05 && Math.abs(x) < 0.95 && Math.abs(z) < 2.3 && y < (z > 1 ? 0.7 : 1);
      expect(inside, `${stops[index]} at ${local.toFixed(3)}`).toBe(false);
    }
  });

  it("only cuts where the light covers the frame, and never whips in between", () => {
    for (let i = 1; i < ts.length; i++) {
      const [a, b] = [PATH(ts[i - 1]), PATH(ts[i])];
      const [ca, cb] = [chapterAt(ts[i - 1]).index, chapterAt(ts[i]).index];
      if (ca !== cb) {
        expect(passageAt(chapterStart(cb)).flood).toBe(1);
        continue;
      }
      if (passageAt(ts[i]).flood > 0.9) continue;
      expect(len(sub(b.pos, a.pos)), `moves at t = ${ts[i]}`).toBeLessThan(0.35);
      expect(degrees(sub(a.look, a.pos), sub(b.look, b.pos)), `turns at t = ${ts[i]}`).toBeLessThan(4);
    }
  });

  it("leaves a side of the frame for every panel's words, and the middle for the skills", () => {
    stops.forEach((id, i) => {
      for (let b = 0; b < BEATS[id]; b++) {
        const { shift } = PATH(globalT(i, (b + 0.5) / BEATS[id]));
        if (id === "paddock" && b === BEATS[id] - 1) expect(Math.abs(shift), "skills").toBeLessThan(0.1);
        else expect(Math.abs(shift), `${id} ${b}`).toBeGreaterThan(0.6);
      }
    });
  });
});
