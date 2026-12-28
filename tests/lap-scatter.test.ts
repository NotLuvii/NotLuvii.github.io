import { describe, expect, it } from "vitest";
import { blastAt, createScatter, SCATTER, PUFFS } from "../src/lap/set/scatter";

const total = () => SCATTER.uPuffs.value.reduce((n, p) => n + p.z, 0);
const run = (s: ReturnType<typeof createScatter>, seconds: number, at: (t: number) => [number, number] | null) => {
  for (let t = 0; t < seconds; t += 1 / 60) s.step(at(t), 1.6, 1 / 60);
};

describe("particles scatter from the pointer", () => {
  it("does nothing while the pointer is still, or away", () => {
    const s = createScatter();
    run(s, 0.5, () => [0.5, 0.5]);
    expect(total()).toBe(0);
    expect(s.alive).toBe(false);
    run(s, 0.5, () => null);
    expect(total()).toBe(0);
  });

  it("pushes them where it goes by, and lets them drift back within three seconds", () => {
    const s = createScatter();
    run(s, 0.5, (t) => [0.3 + 0.8 * t, 0.5]);
    expect(total()).toBeGreaterThan(0.5);
    expect(s.alive).toBe(true);
    // In the picture's own clip coordinates, up being up.
    expect(SCATTER.uPuffs.value.every((p) => p.z === 0 || (p.x > -0.45 && p.x < 0.45 && Math.abs(p.y) < 0.01))).toBe(true);
    run(s, 3, () => [0.7, 0.5]);
    expect(s.alive).toBe(false);
    expect(total()).toBe(0);
  });

  it("never jumps from one frame to the next, however long the pointer goes on", () => {
    const s = createScatter();
    let was = 0;
    let most = 0;
    for (let t = 0; t < 4; t += 1 / 60) {
      s.step([0.5 + 0.35 * Math.sin(t * 5), 0.5 + 0.2 * Math.cos(t * 4)], 1.6, 1 / 60);
      const now = total();
      most = Math.max(most, Math.abs(now - was));
      was = now;
    }
    expect(most).toBeLessThan(0.3);
    expect(SCATTER.uPuffs.value).toHaveLength(PUFFS);
  });

  it("starts afresh where the pointer comes back in: no push across the picture between", () => {
    const s = createScatter();
    run(s, 0.1, () => [0.1, 0.1]);
    s.step(null, 1.6, 1 / 60);
    s.step([0.9, 0.9], 1.6, 1 / 60);
    expect(total()).toBe(0);
  });
});

describe("and from the car", () => {
  it("is still until it comes down, bursts, and has settled within the landing", () => {
    expect(blastAt(NaN)).toEqual([0, 0]);
    expect(blastAt(0)[1]).toBe(0);
    const [near, hard] = blastAt(0.12);
    const [far, soft] = blastAt(1);
    expect(hard).toBeGreaterThan(0.5);
    expect(far).toBeGreaterThan(near);
    expect(soft).toBeLessThan(hard);
    expect(blastAt(1.5)[1]).toBeLessThan(0.02);
  });
});
