import { Color, type Fog, type Mesh, type Scene, type ShaderMaterial } from "three";
import { lap } from "../../content";
import { chapterAt, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";

/** A chapter's colour grade (spec 6.4): applied in linear light before tone mapping, plus the fog and the
    sky it sets in the scene. Colours are linear RGB. */
export type Grade = {
  /** In stops (EV). */
  exposure: number;
  /** 1 leaves it as it is; pivots on mid-grey (0.18). */
  contrast: number;
  /** 1 leaves it as it is. */
  saturation: number;
  lift: Vec3;
  gain: Vec3;
  tint: Vec3;
  fog: { color: Vec3; near: number; far: number };
  sky: { zenith: Vec3; horizon: Vec3 };
};

/** A colour written as sRGB hex, in linear RGB. */
const rgb = (hex: string): Vec3 => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/** The grid's night as Phase 3 drew it: a grade that changes nothing. */
export const NEUTRAL: Grade = {
  exposure: 0,
  contrast: 1,
  saturation: 1,
  lift: [0, 0, 0],
  gain: [1, 1, 1],
  tint: [1, 1, 1],
  fog: { color: rgb("#1a1d26"), near: 30, far: 240 },
  sky: { zenith: rgb("#05070d"), horizon: rgb("#1a1d26") },
};

/** One chapter's mood: the rest is shared. The fog fades into the sky's horizon. */
const grade = (exposure: number, tint: Vec3, horizon: string, zenith: string): Grade => ({
  ...NEUTRAL,
  exposure,
  contrast: 1.05,
  saturation: 0.95,
  tint,
  fog: { color: rgb(horizon), near: 30, far: 240 },
  sky: { zenith: rgb(zenith), horizon: rgb(horizon) },
});

/** Each chapter's grade (the plan's starting values, tuned by eye at the check-in). */
export const GRADES: Record<StopId, Grade> = {
  // Night, neutral.
  grid: grade(0, [1, 1, 1], "#1a1d26", "#05070d"),
  // Cool and clinical.
  "scam-detection": grade(-0.1, [0.92, 0.98, 1.08], "#141b2a", "#04070f"),
  // Violet dusk.
  "resume-analyzer": grade(0, [1.04, 0.95, 1.06], "#1e1626", "#07050d"),
  // Sodium street light.
  "vehicle-counter": grade(0.05, [1.1, 1, 0.88], "#2a1c10", "#070503"),
  // Fluorescent.
  "pit-lane": grade(0.1, [0.94, 1.05, 1], "#12201c", "#030806"),
  // Golden hour, like the photos.
  paddock: grade(0.1, [1.08, 1, 0.92], "#3a2416", "#0b0710"),
  // Night, lifted.
  contact: grade(0.15, [1, 1, 1], "#1a1d26", "#05070d"),
};

const ids = lap.stops.map((s) => s.id) as StopId[];

/** How far either side of a chapter line the grades blend, in each chapter's own progress. */
const BLEND = 0.12;

const mix = (a: number, b: number, k: number) => a * (1 - k) + b * k;
const mix3 = (a: Vec3, b: Vec3, k: number): Vec3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

/** The grade `k` of the way from `a` to `b`. */
export const mixGrade = (a: Grade, b: Grade, k: number): Grade => ({
  exposure: mix(a.exposure, b.exposure, k),
  contrast: mix(a.contrast, b.contrast, k),
  saturation: mix(a.saturation, b.saturation, k),
  lift: mix3(a.lift, b.lift, k),
  gain: mix3(a.gain, b.gain, k),
  tint: mix3(a.tint, b.tint, k),
  fog: { color: mix3(a.fog.color, b.fog.color, k), near: mix(a.fog.near, b.fog.near, k), far: mix(a.fog.far, b.fog.far, k) },
  sky: { zenith: mix3(a.sky.zenith, b.sky.zenith, k), horizon: mix3(a.sky.horizon, b.sky.horizon, k) },
});

const smooth = (x: number) => x * x * (3 - 2 * x);

/** The grade at lap progress t: its own chapter's, or, within BLEND of a chapter line, the two either side
    of it blended (`blend` is how far towards `to`: 0.5 on the line). */
export function gradeAt(t: number): { from: StopId; to: StopId; blend: number; grade: Grade } {
  const { index, local } = chapterAt(t);
  const id = ids[index];
  const between = (from: number, x: number) => {
    const blend = smooth((x + 1) / 2);
    return { from: ids[from], to: ids[from + 1], blend, grade: mixGrade(GRADES[ids[from]], GRADES[ids[from + 1]], blend) };
  };
  if (index < ids.length - 1 && local > 1 - BLEND) return between(index, (local - 1) / BLEND);
  if (index > 0 && local < BLEND) return between(index - 1, local / BLEND);
  return { from: id, to: id, blend: 0, grade: GRADES[id] };
}

/** The grade at lap progress t, or with ?grade=none the grid's neutral night everywhere (the chapter
    lines are still reported). */
export function gradeFor(t: number, mode?: "none"): ReturnType<typeof gradeAt> {
  const at = gradeAt(t);
  return mode === "none" ? { ...at, grade: NEUTRAL } : at;
}

/** Sets the scene's fog and background and the sky dome's colours to a grade. */
export function applyGrade(scene: Scene, sky: Mesh, g: Grade): void {
  const fog = scene.fog as Fog | null;
  if (fog) {
    fog.color.setRGB(...g.fog.color);
    fog.near = g.fog.near;
    fog.far = g.fog.far;
  }
  if (scene.background instanceof Color) scene.background.setRGB(...g.sky.horizon);
  const u = (sky.material as ShaderMaterial).uniforms;
  u.uZenith.value.setRGB(...g.sky.zenith);
  u.uHorizon.value.setRGB(...g.sky.horizon);
}
