import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { Vec3 } from "../src/lap/keyframes";
import { DRIFT, float, hang, HELD, loose, overName, PAST, roam, steer, Swing } from "../src/lap/set/hover";

/** Where a point of the car goes. */
const moved = (p: Vec3, face: Vec3, eye: Vec3) => {
  const [pos, q] = [new Vector3(), new Quaternion()];
  float({ free: 1, shift: [0, 0, 0], turn: [0, 0, 0], face }, eye, pos, q);
  return new Vector3(...p).applyQuaternion(q).add(pos);
};

describe("the car floating", () => {
  const all = Array.from({ length: 9000 }, (_, i) => hang(i / 30, 1, 0, [0, 0, 0]));

  it("drifts slowly about its place, every way", () => {
    for (const key of ["shift", "turn"] as const)
      for (const a of [0, 1, 2]) {
        const v = all.map((h) => h[key][a]);
        expect(Math.max(...v)).toBeGreaterThan(DRIFT[key][a] * 0.6);
        expect(Math.min(...v)).toBeLessThan(-DRIFT[key][a] * 0.6);
        expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(DRIFT[key][a]);
        v.slice(1).forEach((x, i) => expect(Math.abs(x - v[i]) * 30).toBeLessThan(0.15));
      }
  });

  it("hovers, but barely: it bobs up and down by a few centimetres, every few seconds", () => {
    const y = all.map((h) => h.shift[1]);
    for (let from = 0; from + 180 < y.length; from += 90) {
      const six = y.slice(from, from + 180);
      expect(Math.max(...six) - Math.min(...six), `${from / 30} s`).toBeGreaterThan(0.034);
    }
    expect(Math.max(...y) - Math.min(...y)).toBeLessThan(0.1);
    expect(Math.max(...DRIFT.turn)).toBeLessThan(0.03);
    // Over a project's name too, where there is less room.
    expect(overName([0, 0, 0], 1, 1).calm).toBeGreaterThan(0.7);
  });

  it("is held where it stands on the ground; open it drifts less, and still turns to the pointer", () => {
    expect(hang(3, 0, 0, [1, 1, 1])).toEqual(HELD);
    const [pos, q] = [new Vector3(1, 2, 3), new Quaternion()];
    float(HELD, [3, 1, 3], pos, q);
    expect([pos.toArray(), q.toArray()]).toEqual([[1, 2, 3], [0, 0, 0, 1]]);
    expect(Math.abs(hang(1, 1, 1, [0, 0, 0]).turn[1])).toBeLessThan(Math.abs(hang(1, 1, 0, [0, 0, 0]).turn[1]) / 2);
    expect(hang(1, 1, 1, [1, 0, 0]).face[0]).toBeGreaterThan(hang(1, 1, 0, [1, 0, 0]).face[0] * 0.6);
  });

  it("turns its near side to the pointer, wherever it is seen from", () => {
    for (const eye of [[0, 1, 9], [9, 1, 0], [-6, 2, -5]] as Vec3[]) {
      const flat = Math.hypot(eye[0], eye[2]);
      const near: Vec3 = [(1.5 * eye[0]) / flat, 0.5, (1.5 * eye[2]) / flat];
      const right = new Vector3(-eye[0], 0, -eye[2]).cross(new Vector3(0, 1, 0)).normalize();
      const by = (face: Vec3) => moved(near, face, eye).sub(new Vector3(...near));
      // To be seen, but not by much.
      expect(by([1, 0, 0]).dot(right)).toBeGreaterThan(0.15);
      expect(by([1, 0, 0]).dot(right)).toBeLessThan(0.3);
      expect(by([-1, 0, 0]).dot(right)).toBeLessThan(-0.15);
      // The pointer's y goes down the screen.
      expect(by([0, 1, 0]).y).toBeLessThan(-0.07);
      expect(by([0, -1, 0]).y).toBeGreaterThan(0.07);
    }
  });

  it("swings late, a little past the pointer, and comes to rest on it", () => {
    const s = new Swing();
    const xs = Array.from({ length: 600 }, () => (s.step(1, -0.5, 1 / 60), s.x));
    expect(xs[5]).toBeLessThan(0.1);
    expect(Math.max(...xs)).toBeGreaterThan(1.1);
    expect(Math.max(...xs)).toBeLessThan(1 + PAST + 0.01);
    expect([s.x, s.y, s.busy(1, -0.5)]).toEqual([1, -0.5, false]);
    expect(s.face).toEqual([1, -0.5, 0]);
  });

  it("goes the same way at any frame rate", () => {
    const run = (fps: number) => {
      const s = new Swing();
      for (let i = 0; i < fps; i++) s.step(1, 0, 1 / fps);
      return s.x;
    };
    expect(Math.abs(run(30) - run(144))).toBeLessThan(0.02);
  });

  it("each loose piece has a drift of its own", () => {
    const a = loose(4, 1, 1);
    const b = loose(4, 2, 1);
    expect(a.shift).not.toEqual(b.shift);
    expect(Math.hypot(...a.shift)).toBeLessThan(0.035);
    expect(loose(4, 1, 0).shift.map(Math.abs)).toEqual([0, 0, 0]);
  });
});

describe("how much room it has to float in", () => {
  it("has all of it seen whole, and little close up, as what is shown on a part has to stay in the picture", () => {
    for (const far of [4.8, 6, 9]) expect(roam(far, 0, 0)).toBe(1);
    // But it is never nailed down.
    for (const near of [0.5, 1.6, 2.6]) {
      expect(roam(near, 0, 0)).toBeLessThan(0.35);
      expect(roam(near, 0, 0)).toBeGreaterThan(0.1);
    }
  });
  it("holds still while the camera goes through it, and while it falls or flies", () => {
    expect(roam(0.5, 0, 1)).toBe(0);
    expect(roam(6.8, 1, 0)).toBe(0);
    let last = Infinity;
    for (let d = 8; d > 0; d -= 0.1) {
      const k = roam(d, 0, 0);
      expect(k).toBeLessThanOrEqual(last);
      if (last < Infinity) expect(last - k).toBeLessThan(0.08);
      last = k;
    }
  });
});

describe("the front wheels, where the car stands", () => {
  it("steer to the pointer's side of the picture, from ahead and from behind", () => {
    expect(steer(1, [0, 1, 6])).toBeCloseTo(0.3, 6);
    expect(steer(-1, [0, 1, 6])).toBeCloseTo(-0.3, 6);
    expect(steer(1, [0, 1, -6])).toBeCloseTo(-0.3, 6);
    expect(steer(1, [6, 1, 0])).toBeCloseTo(0, 6);
    expect(steer(0, [2, 1, 6])).toBeCloseTo(0, 6);
  });
});
