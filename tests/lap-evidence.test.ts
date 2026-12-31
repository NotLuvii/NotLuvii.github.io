import { Matrix4, Object3D, Quaternion, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { lap, pit } from "../src/content";
import { chapterStart, panelFrom, SPANS, type StopId } from "../src/lap/chapters";
import { buildSet, type Moment } from "../src/lap/set/build";
import { LAPS, placeAt, SAMPLE, samples, speedAt } from "../src/lap/set/braking";
import { braking, SIGNS, signs, template, view } from "../src/lap/set/evidence";
import { lightAt, openAt } from "../src/lap/set/through";
import { DUCT, passageAt } from "../src/lap/look/passage";
import { TOTAL_SPAN } from "../src/lap/chapters";

// The screens' own pictures are drawn on canvases, which there are none of here.
const drawing: object = new Proxy(() => drawing, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : drawing), set: () => true });
vi.stubGlobal("document", { createElement: () => ({ getContext: () => drawing }) });

const ids = lap.stops.map((s) => s.id) as StopId[];

describe("the two laps on the front wheel", () => {
  const [hamilton, russell] = LAPS;
  it("are the ones the recording compares, sample for sample, in order of time", () => {
    for (const l of LAPS) {
      expect(l.speed).toHaveLength(l.time.length);
      l.time.slice(1).forEach((t, i) => expect(t).toBeGreaterThan(l.time[i]));
      // The speed is the road covered in the time: 10 m a step, within what four samples a second can tell.
      l.time.slice(1).forEach((t, i) => expect(Math.abs(36000 / (t - l.time[i]) - (l.speed[i] + l.speed[i + 1]) / 2), `${l.driver} ${i}`).toBeLessThan(12));
    }
  });

  it("show what the label says of them: Hamilton brakes later than Russell", () => {
    const brakes = (l: (typeof LAPS)[number]) => l.speed.findIndex((v, i) => v - l.speed[i + 1] > 9);
    expect(lap.car.why["lap-delta"].text).toContain("Hamilton, in red, brakes later than Russell, in green");
    expect(brakes(hamilton)).toBeGreaterThan(brakes(russell));
    expect(hamilton.color[0]).toBeGreaterThan(hamilton.color[1]);
    expect(russell.color[1]).toBeGreaterThan(russell.color[0]);
  });

  it("are as few points, seen close to, as the telemetry has: four a second", () => {
    const n = samples(russell.time).length;
    expect(n).toBe(Math.floor(russell.time.at(-1)! / SAMPLE) - Math.ceil(russell.time[0] / SAMPLE) + 1);
    expect(placeAt(russell.time, russell.time[3])).toBeCloseTo(3, 9);
    expect(speedAt(russell.speed, 0.5)).toBeCloseTo((russell.speed[0] + russell.speed[1]) / 2, 9);
  });

  it("heat the brakes as they slow, and not before", () => {
    const laps = braking([1, 1, 1]);
    expect(laps.heat(0)).toBe(0);
    expect(laps.heat(0.2)).toBeLessThan(0.1);
    expect(laps.heat(0.75)).toBeGreaterThan(0.9);
  });
});

describe("what is drawn on a car that floats", () => {
  const [at, facing] = [new Vector3(0.05, 0.08, -0.03), new Quaternion().setFromAxisAngle(new Vector3(0.2, 1, 0.1).normalize(), 0.2)];
  const car = new Matrix4().compose(at, facing, new Vector3(1, 1, 1));
  const goes = (o: Object3D, p: Vector3) => (o.updateWorldMatrix(true, false), p.clone().applyMatrix4(o.matrixWorld));

  it("goes with the car, for every project that has any", () => {
    for (const stop of ["lap-delta", "vehicle-counter", "pit-lane"] as const) {
      const set = buildSet(stop, true);
      const moment: Moment = { local: 0.5, into: 2, left: 2, time: 0, started: 9, lit: 0, aspect: 1.6, far: 4 };
      set.update(moment);
      const drawn: Object3D[] = [];
      set.group.traverse((o) => (o.name.startsWith("drawing:") && o.name !== "drawing:view") || o.name === "mark" ? drawn.push(o) : 0);
      expect(drawn.length, stop).toBeGreaterThan(0);
      const p = new Vector3(0.3, 0.4, 1.2);
      const before = drawn.map((o) => goes(o, p));
      set.carry!(at, facing);
      set.update(moment);
      drawn.forEach((o, i) => expect(goes(o, p).distanceTo(before[i].applyMatrix4(car)), `${stop} ${o.name}`).toBeLessThan(1e-6));
    }
  });

  it("keeps the camera's view between its lens and the screen, which hangs where it is", () => {
    const corners = ([[-2, 3, 5], [2, 3, 5], [2, 1.5, 5.4], [-2, 1.5, 5.4]] as const).map((c) => new Vector3(...c));
    const drawing = view(corners.map((c) => c.toArray()), [1, 1, 1]);
    drawing.carry!(at, facing);
    const [mesh] = drawing.meshes;
    const lens = new Vector3(0, 1.045, -0.23);
    expect(goes(mesh, lens).distanceTo(lens.clone().applyMatrix4(car))).toBeLessThan(1e-6);
    for (const c of corners) expect(goes(mesh, c).distanceTo(c)).toBeLessThan(1e-6);
  });
});

describe("what is drawn on the pit lane's parts", () => {
  it("lights one lamp for every warning sign in the sample", () => {
    expect(pit[0].shows).toContain("five warning signs");
    expect(SIGNS).toHaveLength(5);
    const { meshes, set } = signs([1, 1, 1]);
    set({ head: 1, power: 0, close: 0 });
    expect(meshes[0].visible).toBe(false);
    set({ head: 1, power: 1, close: 0 });
    expect(meshes[0].visible).toBe(true);
  });

  it("closes the template on the nose until it fits", () => {
    const { meshes, set } = template([1, 1, 1]);
    set({ head: 0.2, power: 1, close: 0 });
    expect(meshes[0].scale.x).toBeGreaterThan(1);
    set({ head: 1, power: 1, close: 0 });
    for (const m of meshes) expect(m.scale.x).toBeCloseTo(1, 5);
  });
});

describe("a project's drawing in its set", () => {
  const moment = (stop: StopId, into: number): Moment => ({ local: into / SPANS[stop], into, left: SPANS[stop] - into, time: 0, started: 0, lit: 0, aspect: 1.6, far: 4 });
  const drawn = (stop: StopId, into: number) => {
    const set = buildSet(stop);
    set.update(moment(stop, into));
    const on: string[] = [];
    set.group.traverse((o) => o.name.startsWith("drawing:") && o.visible && on.push(o.name));
    return on.sort();
  };
  it("is there while its part is in front of the camera, and at no other time", () => {
    for (const stop of ["lap-delta", "vehicle-counter"] as const) {
      expect(drawn(stop, 1), stop).toEqual([]);
      expect(drawn(stop, 2.4).length, stop).toBeGreaterThan(0);
      expect(drawn(stop, 4), stop).toEqual([]);
    }
    expect(drawn("pit-lane", 1)).toEqual([]);
    expect(drawn("pit-lane", panelFrom("pit-lane", 1.5))).toEqual(["drawing:signs"]);
    expect(drawn("pit-lane", panelFrom("pit-lane", 3.5))[0]).toMatch("drawing:frame");
    expect(drawn("pit-lane", panelFrom("pit-lane", 5.3))).toEqual(["drawing:ways"]);
  });
});

describe("the light on the way through the car", () => {
  it("shows the way out before the line, and opens it only past it, where the next sector stands", () => {
    const line = chapterStart(ids.indexOf("vehicle-counter"));
    expect([lightAt(DUCT.in), openAt(-0.001)]).toEqual([0, 0]);
    expect(lightAt(0)).toBe(1);
    expect(openAt(DUCT.out)).toBe(1);
    expect(passageAt(line + 0.6 / (TOTAL_SPAN - 1)).inside).toBeLessThan(0.5);
  });
});
