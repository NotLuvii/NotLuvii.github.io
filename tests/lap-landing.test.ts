import { describe, expect, it } from "vitest";
import { createLanding, LASTS } from "../src/lap/set/landing";
import { LAND } from "../src/lap/look/passage";

const run = (l: ReturnType<typeof createLanding>, x: number, seconds: number, dt = 1 / 60) => Array.from({ length: Math.round(seconds / dt) }, () => l.step(1, x, dt));

describe("the landing", () => {
  it("happens in its own time once the car comes down, whether or not the scroll goes on", () => {
    const l = createLanding();
    expect(l.step(1, LAND - 0.05, 1 / 60)).toMatchObject({ since: NaN, sink: 0, busy: false });
    const all = [l.step(1, LAND + 0.01, 1 / 60), ...run(l, LAND + 0.01, LASTS + 0.5)];
    expect(all[0].busy).toBe(true);
    // Down first, back up past where it stands, and still at the end.
    const deepest = all.reduce((k, a, i) => (a.sink > all[k].sink ? i : k), 0);
    expect(all[deepest].sink).toBeGreaterThan(0.03);
    expect(all[deepest].sink).toBeLessThan(0.075);
    expect(deepest / 60).toBeLessThan(0.15);
    expect(Math.min(...all.map((a) => a.sink))).toBeLessThan(-0.004);
    expect(all.at(-1)).toMatchObject({ sink: 0, busy: false });
  });

  it("is only for a car that falls there: not for one put there, going back up, or driving", () => {
    const put = createLanding();
    put.step(1, -3, 1 / 60);
    expect(put.step(1, LAND + 0.8, 1 / 60).busy).toBe(false);
    // Taken there at once, however near it was: the keyboard's focus moving on to the section's words.
    const cut = createLanding();
    cut.step(1, LAND - 0.2, 1 / 60);
    expect(cut.step(1, LAND + 0.4, 1 / 60, true).busy).toBe(false);
    expect(cut.step(1, LAND + 0.41, 1 / 60).busy).toBe(false);
    const back = createLanding();
    back.step(1, LAND + 0.3, 1 / 60);
    expect(back.step(1, LAND - 0.02, 1 / 60).busy).toBe(false);
    const other = createLanding();
    other.step(1, LAND - 0.02, 1 / 60);
    expect(other.step(2, LAND + 0.02, 1 / 60).busy).toBe(false);
    const drives = createLanding();
    drives.step(undefined, LAND - 0.02, 1 / 60);
    expect(drives.step(undefined, LAND + 0.02, 1 / 60).busy).toBe(false);
  });

  it("is taken back when the car is lifted off again", () => {
    const l = createLanding();
    l.step(1, LAND - 0.01, 1 / 60);
    l.step(1, LAND + 0.01, 1 / 60);
    expect(l.step(1, LAND - 0.01, 1 / 60)).toMatchObject({ since: NaN, sink: 0, busy: false });
    expect(l.step(1, LAND + 0.01, 1 / 60).busy).toBe(true);
  });

  it("with time held still, follows the scroll", () => {
    const l = createLanding();
    expect(l.still(1, LAND - 0.01).since).toBeNaN();
    expect(l.still(1, LAND + 0.02).sink).toBeGreaterThan(0.01);
    expect(l.still(1, LAND + 0.4)).toMatchObject({ sink: 0, busy: false });
    expect(l.still(undefined, LAND + 0.02).sink).toBe(0);
  });
});
