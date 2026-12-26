import { Box3, type Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { lap, pit } from "../src/content";
import { globalT, PANEL, panelFrom, SPANS, type StopId } from "../src/lap/chapters";
import { PATH } from "../src/lap/path";
import { passageAt } from "../src/lap/look/passage";
import { buildPlaces, crossing, PLACES, placesAt } from "../src/lap/set/places";

/* Where each project is shown: a place of its own round the car, still in the dark. */

const order = lap.stops.map((s) => s.id) as StopId[];
const at = (stop: StopId, screens: number) => globalT(order.indexOf(stop), screens / SPANS[stop]);
const pitAt = (k: number) => at("pit-lane", panelFrom("pit-lane", 2 * k + 1));

describe("the projects' places", () => {
  it("are six, one for each project", () => {
    expect(PLACES.map((p) => p.id)).toEqual([...order.slice(1, 4), ...pit.map((p) => p.id)]);
  });

  it("only its own is there while a project is read, and none where there is no project", () => {
    const only = (t: number) => PLACES.filter((p) => placesAt(t)[p.id] > 0).map((p) => p.id);
    order.slice(1, 4).forEach((id) => expect(only(at(id, PANEL)), id).toEqual([id]));
    pit.forEach((p, k) => expect(only(pitAt(k)), p.id).toEqual([p.id]));
    for (const id of ["grid", "paddock", "contact"] as const) expect(only(at(id, SPANS[id] / 2)), id).toEqual([]);
  });

  it("one that changes while the car stands still does so in the dark inside the car", () => {
    for (const stop of ["lap-delta", "vehicle-counter"] as const) for (const x of [-0.01, 0.01]) expect(Math.max(...Object.values(placesAt(at(stop, x)))), `${stop} ${x}`).toBeLessThan(0.1);
  });

  it("one the car drives out of goes by it, once the way across is clear; one it drives into comes up as it stops", () => {
    const out = (d: number) => at("vehicle-counter", SPANS["vehicle-counter"] - d);
    const zOf = (t: number) => passageAt(t).sets.find((s) => s.id === "vehicle-counter")!.z;
    let seen = 0;
    for (let d = 0.8; d > 0; d -= 0.02) {
      const t = out(d);
      const z = zOf(t);
      if (z > -20) expect(placesAt(t)["vehicle-counter"], `${z} m on`).toBe(1);
      // The first of the roads across is 9 m ahead, and the car's nose 2.5.
      if (z < -5) (expect(crossing(t), `${z} m on`).toBe(0), seen++);
    }
    expect(seen).toBeGreaterThan(3);
    expect(crossing(at("vehicle-counter", PANEL))).toBe(1);
    expect(placesAt(at("pit-lane", -0.1))["scam-detection"]).toBe(0);
  });

  for (const light of [false, true]) {
    const places = buildPlaces(light);
    const boxes = (id: string) => {
      const out: { name: string; box: Box3; points: Vector3[] }[] = [];
      places.of(id)!.group.updateMatrixWorld(true);
      places.of(id)!.group.traverse((o) => {
        const p = (o as Mesh).geometry?.getAttribute("position");
        if (!p) return;
        const points = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
        out.push({ name: o.name, points, box: new Box3().setFromPoints(points) });
      });
      return out;
    };

    it(`stand clear of the car and of the camera's way round it${light ? ", on a phone too" : ""}`, () => {
      for (const { id, stop, from, to } of PLACES) {
        const all = boxes(id).flatMap((b) => b.points);
        // The camera's own places, while this is what stands round it.
        const eyes = Array.from({ length: 60 }, (_, i) => new Vector3(...PATH(at(stop, from + ((to - from) * i) / 60)).pos));
        for (const p of all) {
          // What lies on the ground is under both.
          if (p.y < 0.13) continue;
          // What hangs over the car is over the camera too.
          if (p.y < 4.4) expect(Math.hypot(p.x, p.z), `${id}: ${p.toArray().map((v) => v.toFixed(1))}`).toBeGreaterThan(6.4);
          for (const e of eyes) if (p.distanceTo(e) < 1.6) expect.fail(`${id}: something at ${p.toArray().map((v) => v.toFixed(1))} is ${p.distanceTo(e).toFixed(1)} m from the lens`);
        }
      }
    });

    it(`are a few draws each, and light enough${light ? " for a phone" : ""}`, () => {
      for (const { id } of PLACES) {
        const parts = boxes(id);
        expect(parts.length, id).toBeLessThanOrEqual(2);
        expect(parts.reduce((n, p) => n + p.points.length, 0), id).toBeLessThan(light ? 26000 : 60000);
      }
    });
  }

  it("come and go in time when one takes another's place, and at once when time stands still", () => {
    const places = buildPlaces(true);
    const [a, b] = [pitAt(0), pitAt(1)];
    const show = (t: number, dt?: number) => places.set({ t, time: 1, dt, head: 1, keep: [0, 0], shade: 1 });
    show(a, undefined);
    expect(places.of("scam-detection")!.solid).toBe(1);
    show(b, 0.1);
    const mid = [places.of("scam-detection")!.solid, places.of("resume-analyzer")!.solid];
    for (const v of mid) (expect(v).toBeGreaterThan(0), expect(v).toBeLessThan(1));
    for (let i = 0; i < 12; i++) show(b, 0.1);
    expect([places.of("scam-detection")!.solid, places.of("resume-analyzer")!.solid]).toEqual([0, 1]);
    expect(places.of("scam-detection")!.group.visible).toBe(false);
  });
});
