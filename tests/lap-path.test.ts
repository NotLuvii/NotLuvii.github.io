import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { chapterAt, globalT, type StopId } from "../src/lap/chapters";
import { circuit, TRACK_WIDTH } from "../src/lap/circuit";
import type { Vec3 } from "../src/lap/keyframes";
import { LANDMARKS } from "../src/lap/landmarks";
import { garageSlot, HOLD } from "../src/lap/garages";
import { KEYFRAMES, kf, PATH } from "../src/lap/path";
import { more } from "../src/content";

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const degrees = (a: Vec3, b: Vec3) => (Math.acos(Math.min(1, Math.max(-1, dot(a, b) / (len(a) * len(b))))) * 180) / Math.PI;
const SAMPLES = 2000;
const ts = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
const stops = lap.stops.map((s) => s.id);
const index = (id: StopId) => stops.indexOf(id);

/** Horizontal distance from p to the track's centreline. */
const centreline = Array.from({ length: 2000 }, (_, i) => circuit.at(i / 2000, 0, 0));
const offTrack = (p: Vec3) => Math.min(...centreline.map((c) => Math.hypot(p[0] - c[0], p[2] - c[2])));

describe("the pit lane", () => {
  it("the camera stops square on each garage at its slot", () => {
    const n = more.length;
    const near = (t: number) => KEYFRAMES.filter((k) => Math.abs(k.at - t) < 1e-9);
    for (let i = 0; i < n; i++) {
      const [arrive] = near(globalT(index("pit-lane"), garageSlot(i, n)));
      const [leave] = near(globalT(index("pit-lane"), garageSlot(i, n) + HOLD));
      expect(arrive, `garage ${i} arrives`).toBeDefined();
      expect(leave, `garage ${i} leaves`).toBeDefined();
      // Square on: both keyframes look across at the same garage.
      expect(Math.hypot(arrive.look[0] - leave.look[0], arrive.look[2] - leave.look[2])).toBeLessThan(7);
    }
  });
});

describe("kf", () => {
  it("places a keyframe at its stop's progress, on the racing line unless told otherwise", () => {
    const k = kf("resume-analyzer", 0.5, { u: 0.4, height: 1.5, lookU: 0.42, fov: 50 });
    expect(k.at).toBeCloseTo(globalT(index("resume-analyzer"), 0.5), 12);
    expect(k.pos).toEqual(circuit.at(0.4, circuit.line(0.4), 1.5));
    expect(k.look).toEqual(circuit.at(0.42, circuit.line(0.42), 1.5));
    const o = kf("grid", 0, { u: 0.1, side: -4, height: 9, lookU: 0.2, lookSide: 2, lookHeight: 3, fov: 40, roll: 0.1 });
    expect(o).toEqual({ at: 0, pos: circuit.at(0.1, -4, 9), look: circuit.at(0.2, 2, 3), fov: 40, roll: 0.1, u: 0.1 });
  });
});

describe("the camera path", () => {
  it("has 40–60 keyframes, sorted, with distinct times from 0 to 1", () => {
    expect(KEYFRAMES.length).toBeGreaterThanOrEqual(40);
    expect(KEYFRAMES.length).toBeLessThanOrEqual(60);
    expect(KEYFRAMES[0].at).toBe(0);
    expect(KEYFRAMES[KEYFRAMES.length - 1].at).toBe(1);
    for (let i = 1; i < KEYFRAMES.length; i++) expect(KEYFRAMES[i].at).toBeGreaterThan(KEYFRAMES[i - 1].at);
  });

  it("gives every stop at least three keyframes", () => {
    for (const s of stops) {
      const mine = KEYFRAMES.filter((k) => k.at < 1 && chapterAt(k.at).index === index(s));
      expect(mine.length + (s === "contact" ? 1 : 0), s).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps every fov between 28 and 70", () => {
    for (const k of KEYFRAMES) {
      expect(k.fov).toBeGreaterThanOrEqual(28);
      expect(k.fov).toBeLessThanOrEqual(70);
    }
  });

  it("never dips below a metre above the road", () => {
    let low = { y: Infinity, t: 0 };
    for (const t of ts) if (PATH(t).pos[1] < low.y) low = { y: PATH(t).pos[1], t };
    expect(low.y, `at t = ${low.t}`).toBeGreaterThanOrEqual(1);
  });

  it("never whips: the view turns no more than 25° per 0.005 of progress", () => {
    let worst = { deg: 0, t: 0 };
    for (const t of ts) {
      const a = PATH(t);
      const b = PATH(Math.min(1, t + 0.005));
      const deg = degrees(sub(a.look, a.pos), sub(b.look, b.pos));
      if (deg > worst.deg) worst = { deg, t };
    }
    expect(worst.deg, `at t = ${worst.t}`).toBeLessThanOrEqual(25);
  });

  it("never flies through a landmark", () => {
    for (const l of LANDMARKS) {
      const c = circuit.at(l.u, l.side, l.height + l.size[1] / 2);
      const along = circuit.tangent(l.u);
      const across: Vec3 = [-along[2], 0, along[0]];
      for (const t of ts) {
        const d = sub(PATH(t).pos, c);
        const inside =
          Math.abs(dot(d, across)) < l.size[0] / 2 + 0.5 && Math.abs(d[1]) < l.size[1] / 2 + 0.5 && Math.abs(dot(d, along)) < l.size[2] / 2 + 0.5;
        expect(inside, `${l.stop} ${l.kind} at t = ${t}`).toBe(false);
      }
    }
  });

  for (const stop of ["scam-detection", "resume-analyzer", "vehicle-counter"] as const)
    it(`pulls up and out to frame ${stop}'s landmark at the chapter's reading moment`, () => {
      const l = LANDMARKS.find((l) => l.stop === stop && ["screen", "tower", "bridge"].includes(l.kind))!;
      const pose = PATH(globalT(index(stop), 0.5));
      const centre = circuit.at(l.u, l.side, l.height + l.size[1] / 2);
      expect(degrees(sub(pose.look, pose.pos), sub(centre, pose.pos))).toBeLessThan(20);
      expect(len(sub(centre, pose.pos))).toBeLessThan(60);
      expect(pose.pos[1]).toBeGreaterThanOrEqual(6);
      expect(pose.pos[1]).toBeLessThanOrEqual(25);
    });

  it("rides at driver-eye height on the racing line between the moments", () => {
    for (const [stop, local] of [["scam-detection", 0.2], ["resume-analyzer", 0.1], ["vehicle-counter", 0.15]] as const) {
      const p = PATH(globalT(index(stop), local)).pos;
      expect(p[1], stop).toBeGreaterThanOrEqual(1.2);
      expect(p[1], stop).toBeLessThanOrEqual(2);
      expect(offTrack(p), stop).toBeLessThan(TRACK_WIDTH / 2);
    }
  });

  it("leaves the track for the pit lane and the paddock, and comes back for the finish", () => {
    expect(offTrack(PATH(globalT(index("pit-lane"), 0.5)).pos)).toBeGreaterThan(TRACK_WIDTH / 2 + 8);
    expect(offTrack(PATH(globalT(index("paddock"), 0.5)).pos)).toBeGreaterThan(TRACK_WIDTH / 2 + 8);
    expect(offTrack(PATH(1).pos)).toBeLessThan(TRACK_WIDTH / 2);
  });

  it("keeps the focus between 2 m and 400 m all round the lap", () => {
    for (let i = 0; i <= 4000; i++) {
      const { focus } = PATH(i / 4000);
      expect(focus, `t = ${i / 4000}`).toBeGreaterThanOrEqual(2);
      expect(focus, `t = ${i / 4000}`).toBeLessThanOrEqual(400);
    }
  });

  for (const stop of stops)
    it(`focuses on ${stop}'s landmark at its reading moment, so it's sharp while the text is read`, () => {
      const pose = PATH(globalT(index(stop), 0.5));
      // The chapter's landmark the camera is looking at (the pit lane has one per garage).
      const view = sub(pose.look, pose.pos);
      const [l] = LANDMARKS.filter((l) => l.stop === stop)
        .map((l) => ({ l, centre: circuit.at(l.u, l.side, l.height + l.size[1] / 2) }))
        .sort((a, b) => degrees(view, sub(a.centre, pose.pos)) - degrees(view, sub(b.centre, pose.pos)));
      const distance = len(sub(l.centre, pose.pos));
      expect(Math.abs(pose.focus - distance), `focus ${pose.focus.toFixed(1)} m, landmark ${distance.toFixed(1)} m`).toBeLessThanOrEqual(distance * 0.15);
    });
});
