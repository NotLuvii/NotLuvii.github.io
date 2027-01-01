import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import type { StopId } from "../src/lap/chapters";
import { createDrift, MOTES } from "../src/lap/set/dust";
import { LOOKS, PIT_LOOKS } from "../src/lap/set/sets";

const ids = lap.stops.map((s) => s.id) as StopId[];

describe("what is in the air", () => {
  it("every dark section has its own, near and far, and the paddock's white stays clear", () => {
    const dark = ids.filter((i) => i !== "paddock");
    for (const id of dark) expect(LOOKS[id].dust.amount, id).toBeGreaterThan(0.5);
    expect(LOOKS.paddock.dust.amount).toBe(0);
    // No two move alike.
    expect(new Set(dark.map((id) => { const { fall, wind, sway } = LOOKS[id].dust; return `${fall} ${wind} ${sway}`; })).size).toBe(dark.length);
    // Embers rise from the grid.
    expect(LOOKS.grid.dust.fall).toBeLessThan(0);
  });
  it("hangs in the lamp's light rather than flies through it: no rain, no streaks, while the car floats", () => {
    for (const l of [LOOKS["f1-simulator"], LOOKS["lap-delta"], LOOKS["vehicle-counter"], ...PIT_LOOKS]) expect(Math.hypot(l.dust.fall, l.dust.wind)).toBeLessThan(1);
  });
  it("is a scatter to look through, not a blizzard", () => {
    expect(MOTES.reduce((n, m) => n + m.full, 0)).toBeLessThanOrEqual(1000);
    expect(MOTES.reduce((n, m) => n + m.light, 0)).toBeLessThanOrEqual(160);
  });
  it("phones get far fewer", () => {
    for (const layer of MOTES) expect(layer.light).toBeLessThanOrEqual(layer.full / 2.5);
  });
  it("goes from one speed to another without a leap, however long the visit has been", () => {
    const drift = createDrift();
    for (let t = 0; t < 600; t += 0.5) drift.step({ fall: 0.05, wind: 0.7 }, 0.5);
    const [y, z] = drift.gone;
    drift.step({ fall: 3.4, wind: 0.2 }, 1 / 60);
    expect(Math.abs(drift.gone[0] - y)).toBeLessThan(0.06);
    expect(Math.abs(drift.gone[1] - z)).toBeLessThan(0.02);
  });
});
