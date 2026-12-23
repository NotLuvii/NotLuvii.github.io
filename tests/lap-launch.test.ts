import { describe, expect, it } from "vitest";
import { SPANS } from "../src/lap/chapters";
import { createLaunch, heard, GO_AT, LIGHTS_AT, PACE, STEP } from "../src/lap/set/launch";

const DT = 1 / 60;
type L = ReturnType<typeof createLaunch>;
const run = (l: L, s: number, seconds: number) => {
  let state = l.step(s, 0);
  for (let t = 0; t < seconds; t += DT) state = l.step(s, DT);
  return state;
};

describe("the finish", () => {
  it("lights one more lamp with each step of the scroll", () => {
    const l = createLaunch();
    expect(run(l, LIGHTS_AT - 0.01, 2)).toMatchObject({ lit: 0, gone: 0, black: 0 });
    for (let i = 0; i < 5; i++) expect(run(l, LIGHTS_AT + i * STEP + 0.01, 1), `step ${i + 1}`).toMatchObject({ lit: i + 1, gone: 0, black: 0 });
  });

  it("the sixth launches the car, in its own time, into black", () => {
    const l = createLaunch();
    run(l, GO_AT - 0.01, 3);
    expect(run(l, GO_AT + 0.01, 0.5).lit).toBe(0);
    const after = run(l, GO_AT + 0.01, 1);
    expect(after.gone).toBeGreaterThan(5);
    expect(run(l, GO_AT + 0.01, 3)).toMatchObject({ black: 1, busy: false });
  });

  it("counts all five out however hard the scroll was flicked", () => {
    const l = createLaunch();
    const seen: number[] = [];
    let launched = 0;
    for (let t = 0; t < 4; t += DT) {
      const s = l.step(SPANS.contact - 1, DT);
      if (s.gone === 0 && s.lit !== seen.at(-1)) seen.push(s.lit);
      if (s.gone > 0 && !launched) launched = t;
    }
    expect(seen.filter((n) => n > 0)).toEqual([1, 2, 3, 4, 5]);
    expect(launched).toBeGreaterThan(4 * PACE);
  });

  it("scrolled back, the car returns and the lights with it", () => {
    const l = createLaunch();
    run(l, GO_AT + 0.01, 5);
    expect(run(l, LIGHTS_AT + 2 * STEP + 0.01, 3)).toMatchObject({ lit: 3, gone: 0, black: 0, busy: false });
    expect(run(l, 0, 1)).toMatchObject({ lit: 0, gone: 0, black: 0 });
  });

  it("runs back from black however long the page stood there, and through a gap in the drawing", () => {
    const l = createLaunch();
    run(l, GO_AT + 0.01, 5);
    // Black, nothing is drawn: the next frame comes with all that time behind it.
    expect(l.step(LIGHTS_AT, 8).black).toBeGreaterThan(0.9);
    expect(run(l, LIGHTS_AT + 0.01, 2)).toMatchObject({ lit: 1, gone: 0, black: 0 });
    const m = createLaunch();
    run(m, GO_AT - 0.01, 3);
    m.step(GO_AT + 0.01, DT);
    expect(m.step(GO_AT + 0.01, 30).black).toBeLessThan(0.5);
  });

  it("waits, unlit, for a car that hasn't arrived", () => {
    const l = createLaunch();
    for (let t = 0; t < 5; t += DT) expect(l.step(GO_AT + 0.1, DT, false)).toMatchObject({ lit: 0, gone: 0, black: 0 });
    expect(run(l, GO_AT + 0.1, 0.1).lit).toBe(1);
  });

  it("with time held still, is where the scroll says", () => {
    const l = createLaunch();
    expect(l.still(LIGHTS_AT + 3 * STEP + 0.01)).toMatchObject({ lit: 4, gone: 0, black: 0, busy: false });
    expect(l.still(SPANS.contact - 1)).toMatchObject({ lit: 0, black: 1, busy: false });
  });

  it("fits the chapter: the lights start once its words stand, and the scroll goes past the launch", () => {
    // A link to a stop lands 0.6 of a screen in (lap.css, scroll-margin-top).
    expect(LIGHTS_AT).toBeGreaterThan(0.6);
    expect(GO_AT).toBeLessThan(SPANS.contact - 1 - 0.05);
  });

  it("answers the scroll at once when the camera is there, and waits for it when it is on its way", () => {
    expect(heard(LIGHTS_AT, GO_AT + 0.01)).toBe(GO_AT + 0.01);
    expect(heard(GO_AT, 0.2)).toBe(0.2);
    expect(heard(-8, GO_AT + 0.1)).toBe(-8);
  });

  it("launches as a car does: slowly for an instant, then gone within about a second", () => {
    const l = createLaunch();
    run(l, GO_AT - 0.01, 3);
    let t = 0;
    let s = l.step(GO_AT + 0.01, DT);
    while (s.gone === 0) s = l.step(GO_AT + 0.01, DT);
    const metres: number[] = [];
    for (; t < 1.2; t += DT) metres.push((s = l.step(GO_AT + 0.01, DT)).gone);
    expect(metres[11]).toBeLessThan(0.6);
    expect(metres.at(-1)!).toBeGreaterThan(6);
    // The wheels turn further than the car goes: they spin.
    expect(s.spun).toBeGreaterThan(s.gone + 0.5);
  });
});
