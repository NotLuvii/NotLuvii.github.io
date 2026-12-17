import { Color, Fog, Mesh, Scene, ShaderMaterial, SphereGeometry } from "three";
import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { chapterStart, globalT, type StopId } from "../src/lap/chapters";
import { applyGrade, gradeAt, GRADES, mixGrade, type Grade } from "../src/lap/look/grade";
import { FOG } from "../src/lap/world/surface";

const ids = lap.stops.map((s) => s.id) as StopId[];
/** Every number in a grade, in a fixed order. */
const numbers = (g: Grade) => [
  g.exposure, g.contrast, g.saturation, ...g.lift, ...g.gain, ...g.tint, ...g.fog.color, g.fog.near, g.fog.far, ...g.sky.zenith, ...g.sky.horizon,
  g.bloom, ...g.lamp, g.air.mist, g.air.dust, g.air.fall, g.air.clouds, g.air.wet,
];

describe("the grade per chapter", () => {
  it("is each chapter's own grade at its reading moment", () => {
    ids.forEach((id, i) => {
      const at = gradeAt(globalT(i, 0.5));
      expect(at).toMatchObject({ from: id, to: id, blend: 0 });
      expect(at.grade).toEqual(GRADES[id]);
    });
  });

  it("blends smoothly across every boundary", () => {
    const all = ids.map((id) => numbers(GRADES[id]));
    const range = all[0].map((_, j) => Math.max(...all.map((n) => n[j])) - Math.min(...all.map((n) => n[j])));
    // The biggest step of each number between neighbouring samples, as a share of its range.
    const worst = range.map(() => ({ step: 0, t: 0 }));
    let last = numbers(gradeAt(0).grade);
    for (let s = 1; s <= 20_000; s++) {
      const next = numbers(gradeAt(s / 20_000).grade);
      next.forEach((v, j) => {
        const step = range[j] > 0 ? Math.abs(v - last[j]) / range[j] : Math.abs(v - last[j]);
        if (step > worst[j].step) worst[j] = { step, t: s / 20_000 };
      });
      last = next;
    }
    worst.forEach((w, j) => expect(w.step, `number ${j} at t=${w.t}`).toBeLessThanOrEqual(0.02));
    for (let i = 1; i < ids.length; i++) expect(gradeAt(chapterStart(i))).toMatchObject({ from: ids[i - 1], to: ids[i], blend: 0.5 });
  });

  it("blends from each chapter's middle to the next one's, so the mood is always on its way somewhere", () => {
    for (let i = 0; i < ids.length - 1; i++) {
      const late = gradeAt(globalT(i, 0.75));
      expect(late, ids[i]).toMatchObject({ from: ids[i], to: ids[i + 1] });
      expect(late.blend, ids[i]).toBeGreaterThan(0.05);
      expect(late.blend, ids[i]).toBeLessThan(0.5);
      const early = gradeAt(globalT(i + 1, 0.25));
      expect(early, ids[i + 1]).toMatchObject({ from: ids[i], to: ids[i + 1] });
      expect(early.blend, ids[i + 1]).toBeGreaterThan(0.5);
      expect(early.blend, ids[i + 1]).toBeLessThan(0.95);
    }
  });

  it("gives every chapter its air, lamps and bloom, in range", () => {
    for (const id of ids) {
      const g = GRADES[id];
      expect(g.bloom, id).toBeGreaterThanOrEqual(0.5);
      expect(g.bloom, id).toBeLessThanOrEqual(1.5);
      for (const v of g.lamp) {
        expect(v, id).toBeGreaterThanOrEqual(0);
        expect(v, id).toBeLessThanOrEqual(1);
      }
      for (const k of ["mist", "dust", "clouds", "wet"] as const) {
        expect(g.air[k], `${id} ${k}`).toBeGreaterThanOrEqual(0);
        expect(g.air[k], `${id} ${k}`).toBeLessThanOrEqual(1);
      }
      expect(g.air.fall, id).toBeGreaterThanOrEqual(0);
      expect(g.air.fall, id).toBeLessThanOrEqual(6);
    }
  });

  it("makes neighbouring chapters different places: their fog distances differ", () => {
    for (let i = 1; i < ids.length; i++) {
      const [a, b] = [GRADES[ids[i - 1]].fog, GRADES[ids[i]].fog];
      expect(a.near !== b.near || a.far !== b.far, `${ids[i - 1]} → ${ids[i]}`).toBe(true);
    }
  });

  it("rains only on the vehicle counter, its wettest and mistiest chapter", () => {
    const vc = GRADES["vehicle-counter"].air;
    for (const id of ids.filter((id) => id !== "vehicle-counter")) {
      const a = GRADES[id].air;
      expect(a.fall, id).toBeLessThanOrEqual(0.2);
      expect(a.wet, id).toBeLessThan(vc.wet);
      expect(a.mist, id).toBeLessThan(vc.mist);
    }
    expect(vc.fall).toBeGreaterThan(2);
  });

  it("keeps the fog inside the distance the trackside culling assumes", () => {
    for (const id of ids) {
      expect(GRADES[id].fog.far).toBeLessThanOrEqual(FOG.far);
      expect(GRADES[id].fog.near).toBeLessThan(GRADES[id].fog.far);
    }
  });

  it("never tints the world past 12% on any channel, so the racing line keeps its hue", () => {
    for (const id of ids) for (const v of GRADES[id].tint) expect(Math.abs(v - 1), id).toBeLessThanOrEqual(0.12 + 1e-9);
  });

  it("gives the vehicle counter sodium light and the scam detector a cool one", () => {
    const warmth = (g: Grade) => g.tint[0] / g.tint[2];
    expect(warmth(GRADES["vehicle-counter"])).toBeGreaterThan(1);
    expect(warmth(GRADES["scam-detection"])).toBeLessThan(1);
  });

  it("mixGrade at 0 and 1 returns its ends", () => {
    const a = GRADES["scam-detection"];
    const b = GRADES.paddock;
    expect(mixGrade(a, b, 0)).toEqual(a);
    expect(mixGrade(a, b, 1)).toEqual(b);
  });

  it("sets the scene's fog, background and sky", () => {
    const scene = new Scene();
    scene.fog = new Fog(0x000000, 1, 2);
    scene.background = new Color(0x000000);
    const sky = new Mesh(new SphereGeometry(1), new ShaderMaterial({ uniforms: { uZenith: { value: new Color() }, uHorizon: { value: new Color() } } }));
    const g = GRADES["vehicle-counter"];
    applyGrade(scene, sky, g);
    const fog = scene.fog as Fog;
    expect(fog.color.toArray()).toEqual(g.fog.color);
    expect([fog.near, fog.far]).toEqual([g.fog.near, g.fog.far]);
    expect((scene.background as Color).toArray()).toEqual(g.sky.horizon);
    const u = (sky.material as ShaderMaterial).uniforms;
    expect(u.uZenith.value.toArray()).toEqual(g.sky.zenith);
    expect(u.uHorizon.value.toArray()).toEqual(g.sky.horizon);
  });
});

describe("?grade=none", () => {
  it("keeps the grid's night everywhere, with the chapter lines still reported", async () => {
    const { gradeFor } = await import("../src/lap/look/grade");
    const { NEUTRAL } = await import("../src/lap/look/grade");
    for (const t of [0, 0.3, chapterStart(3), 0.9, 1]) {
      const off = gradeFor(t, "none");
      expect(off.grade).toBe(NEUTRAL);
      expect({ from: off.from, to: off.to, blend: off.blend }).toEqual({ from: gradeAt(t).from, to: gradeAt(t).to, blend: gradeAt(t).blend });
      expect(gradeFor(t).grade).toEqual(gradeAt(t).grade);
    }
  });
});
