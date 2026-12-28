import type { Mesh, Points } from "three";
import { describe, expect, it } from "vitest";
import { lap, pit } from "../src/content";
import { globalT, PANEL, panelFrom, SPANS, type StopId } from "../src/lap/chapters";
import { passageAt } from "../src/lap/look/passage";
import { buildPlaces, PLACES, placesAt, shape } from "../src/lap/set/places";

/* What is round the car for each project: particles, in a shape of its own. */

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

  it("one the car drives into comes up as it stops, and one it drives out of goes by it", () => {
    expect(placesAt(at("pit-lane", -0.1))["scam-detection"]).toBe(0);
    const t = at("vehicle-counter", SPANS["vehicle-counter"] - 0.4);
    expect(passageAt(t).sets.some((s) => s.id === "vehicle-counter")).toBe(true);
    expect(placesAt(t)["vehicle-counter"]).toBe(1);
  });

  it("are particles and nothing else: no scenery is modelled here", () => {
    for (const light of [false, true])
      for (const { group } of buildPlaces(light).all)
        group.traverse((o) => {
          expect((o as Mesh).isMesh ?? false).toBe(false);
          if (o !== group) expect((o as Points).isPoints).toBe(true);
        });
  });

  it("are each another shape, one draw, and light enough for a phone", () => {
    const seen = new Set<string>();
    for (const [light, most] of [[false, 12000], [true, 3600]] as const)
      for (const { id } of PLACES) {
        const { position: p, tint } = shape(id, light);
        expect(p.length / 3, id).toBeLessThanOrEqual(most);
        expect(p.length, id).toBe(tint.length);
        expect(p.every(Number.isFinite) && tint.every((v) => v >= 0), id).toBe(true);
        // On the ground or over it, and near enough to come out of the dark.
        let [low, far] = [Infinity, 0];
        for (let i = 0; i < p.length; i += 3) [low, far] = [Math.min(low, p[i + 1]), Math.max(far, Math.hypot(p[i], p[i + 2]))];
        expect(low, id).toBeGreaterThan(0);
        expect(far, id).toBeLessThan(26);
        seen.add(Array.from(p.slice(0, 30)).join());
      }
    expect(seen.size).toBe(12);
  });

  it("stand clear of the car: only the air of the wind tunnel goes over it", () => {
    for (const { id } of PLACES) {
      if (id === "lap-delta") continue;
      const { position: p } = shape(id, false);
      let near = Infinity;
      for (let i = 0; i < p.length; i += 3) near = Math.min(near, Math.hypot(p[i], p[i + 2]));
      expect(near, id).toBeGreaterThan(4.5);
    }
  });

  it("are the same on every visit", () => {
    for (const { id } of PLACES) expect(shape(id, true).position).toEqual(shape(id, true).position);
  });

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
