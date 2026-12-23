import { describe, expect, it } from "vitest";
import { about, lap } from "../src/content";
import { BEATS, chapterStart, globalT, screensAt, SPANS, type StopId } from "../src/lap/chapters";
import { passageAt } from "../src/lap/look/passage";
import { PROJECTS } from "../src/lap/projects";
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
  it("each tool has its own: the front wing is scanned, a wheel goes missing, and the car that's counted is whole", () => {
    for (const b of [0, 1]) {
      expect(out("scam-detection", beat("scam-detection", b))).toEqual(["front-wing", "nose"]);
      expect(out("resume-analyzer", beat("resume-analyzer", b))).toEqual(["wheel-front-left"]);
      expect(out("vehicle-counter", beat("vehicle-counter", b))).toEqual([]);
    }
  });

  it("every project after the first lifts a part of its own", () => {
    const lifted = PROJECTS.map((_, k) => out("pit-lane", beat("pit-lane", k)).join());
    expect(lifted[0]).toBe("");
    expect(new Set(lifted).size).toBe(PROJECTS.length);
  });

  it("the car is whole on the grid and at the finish", () => {
    for (const l of [0, 0.3, 0.6]) expect(out("grid", l)).toEqual([]);
    for (const l of [0.3, 0.6, 1]) expect(out("contact", l)).toEqual([]);
  });

  it("only moves parts the car has", () => {
    for (const c of CUES) for (const part of Object.keys(c.parts)) expect(Object.keys(OPEN), part).toContain(part);
  });

  it("goes from one chapter to the next in the light: a part is on its way on at least one line", () => {
    const moving = ids.slice(1).filter((_, i) => {
      const [a, b] = [partsAt(chapterStart(i + 1) - 0.002), partsAt(chapterStart(i + 1) + 0.002)];
      return Object.keys(OPEN).some((p) => Math.hypot(...[0, 1, 2].map((k) => (a[p]?.at[k] ?? 0) - (b[p]?.at[k] ?? 0))) > 1e-4);
    });
    expect(moving.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < ids.length; i++) expect(passageAt(chapterStart(i)).flood).toBe(1);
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
