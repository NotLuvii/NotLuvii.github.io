import { describe, expect, it } from "vitest";
import { about, lap, pit } from "../src/content";
import { passageAt, TOP } from "../src/lap/look/passage";
import { BEATS, chapterStart, globalT, screensAt, SPANS, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import { CUES, partsAt } from "../src/lap/set/choreography";
import { OPEN } from "../src/lap/set/car";

const ids = lap.stops.map((s) => s.id) as StopId[];
const at = (id: StopId, local: number) => partsAt(globalT(ids.indexOf(id), local));
const out = (id: StopId, local: number) =>
  Object.entries(at(id, local))
    .filter(([, p]) => Math.hypot(...p.at) > 0.05)
    .map(([name]) => name)
    .sort();
const beat = (id: StopId, b: number) => (b + 0.5) / BEATS[id];

describe("the parts that come forward", () => {
  it("each tool has its own: the cockpit is bared, a wheel comes off, and the car that's counted is whole", () => {
    // Over its name the car is whole.
    for (const id of ["f1-simulator", "lap-delta", "vehicle-counter"] as const) expect(out(id, beat(id, 0)), id).toEqual([]);
    for (const b of [1, 2]) {
      expect(out("f1-simulator", beat("f1-simulator", b))).toEqual(["cover"]);
      expect(out("lap-delta", beat("lap-delta", b))).toEqual(["wheel-front-left"]);
      expect(out("vehicle-counter", beat("vehicle-counter", b))).toEqual([]);
    }
  });

  it("every project in the pit lane lifts the part its words name", () => {
    pit.forEach((p, k) => expect(out("pit-lane", beat("pit-lane", k)), p.title).toEqual([lap.car.whyPit[p.id as keyof typeof lap.car.whyPit].part]));
  });

  it("the car is whole on the grid and at the finish", () => {
    for (const l of [0, 0.3, 0.6]) expect(out("grid", l)).toEqual([]);
    for (const l of [0.3, 0.6, 1]) expect(out("contact", l)).toEqual([]);
  });

  it("only moves parts the car has", () => {
    for (const c of CUES) for (const part of Object.keys(c.parts)) expect(Object.keys(OPEN), part).toContain(part);
  });

  it("is whole again to drive: every part is home on every chapter line", () => {
    for (let i = 1; i < ids.length; i++) expect(partsAt(chapterStart(i)), ids[i]).toEqual({});
  });

  it("clicks home before the car pulls away, and leaves once it has all but stopped", () => {
    for (let i = 1; i < ids.length; i++)
      for (let x = -0.7; x <= 0.7; x += 0.01) {
        const t = chapterStart(i) + x / (TOTAL_SPAN - 1);
        if (passageAt(t).flood * TOP > 25) expect(partsAt(t), `${ids[i]} ${x.toFixed(2)}`).toEqual({});
      }
  });

  it("never jumps", () => {
    let last = partsAt(0);
    for (let s = 1; s <= 8000; s++) {
      const now = partsAt(s / 8000);
      const far = Object.keys(OPEN).filter((p) => Math.hypot(...[0, 1, 2].map((k) => (now[p]?.at[k] ?? 0) - (last[p]?.at[k] ?? 0))) >= 0.05);
      if (far.length) expect.fail(`${far} at ${s / 8000}`);
      last = now;
    }
  });
});

describe("screens of scroll", () => {
  it("counts them from a stop's start", () => {
    ids.forEach((id, i) => {
      expect(screensAt(chapterStart(i), i)).toBeCloseTo(0, 9);
      if (i < ids.length - 1) expect(screensAt(chapterStart(i + 1), i)).toBeCloseTo(SPANS[id], 9);
    });
  });
});

describe("the skills on the car", () => {
  it("puts every skill on exactly one part, and none that isn't in the skills", () => {
    const placed = lap.car.skills.flatMap((s) => s.items as readonly string[]);
    expect([...placed].sort()).toEqual(about.skills.flatMap((g) => g.items).sort());
    expect(new Set(lap.car.skills.map((s) => s.part)).size).toBe(lap.car.skills.length);
  });
});
