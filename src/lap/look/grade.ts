import { Color, type Fog, type Mesh, type Scene, type ShaderMaterial } from "three";
import { lap } from "../../content";
import { chapterAt, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";

/** A chapter's mood (spec 6.4, widened at the Phase 4 check-in): its colour grade, applied in linear light
    before tone mapping; the fog and the sky it sets in the scene; how much it blooms; the colour of its
    floodlights (which also tints the warp's flash at its lines); and its air. Colours are linear RGB. */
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
  /** Multiplies the bloom's strength. */
  bloom: number;
  /** The floodlights' colour: their heads, the pools under them, the dust in them, the flash. */
  lamp: Vec3;
  /** Each 0–1 but `fall`: low mist, dust in the floodlights, the dust's fall in m/s (drizzle above 2), cloud
      cover, and how much of the track is wet. */
  air: { mist: number; dust: number; fall: number; clouds: number; wet: number };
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
  bloom: 1,
  lamp: rgb("#ffe2b0"),
  air: { mist: 0.25, dust: 0.5, fall: 0.15, clouds: 0.3, wet: 0.15 },
};

type Mood = {
  exposure: number;
  tint: Vec3;
  horizon: string;
  zenith: string;
  fog: [near: number, far: number];
  lamp: string;
  bloom: number;
  air: Grade["air"];
};

/** One chapter's mood: the rest is shared. The fog fades into the sky's horizon. */
const grade = (m: Mood): Grade => ({
  ...NEUTRAL,
  exposure: m.exposure,
  contrast: 1.05,
  saturation: 0.95,
  tint: m.tint,
  fog: { color: rgb(m.horizon), near: m.fog[0], far: m.fog[1] },
  sky: { zenith: rgb(m.zenith), horizon: rgb(m.horizon) },
  bloom: m.bloom,
  lamp: rgb(m.lamp),
  air: m.air,
});

/** Each chapter's mood (tuned by eye at the check-ins). Each is a different place: clear and cold, hazy
    violet, a wet sodium-lit night in the rain, fluorescent pits, a golden paddock. */
export const GRADES: Record<StopId, Grade> = {
  // Night, neutral.
  grid: grade({ exposure: 0, tint: [1, 1, 1], horizon: "#1a1d26", zenith: "#05070d", fog: [30, 240], lamp: "#ffe2b0", bloom: 1, air: { mist: 0.25, dust: 0.5, fall: 0.15, clouds: 0.3, wet: 0.15 } }),
  // Cool and clinical: clear, starry, dry, far-seeing.
  "scam-detection": grade({ exposure: -0.1, tint: [0.92, 0.98, 1.08], horizon: "#141b2a", zenith: "#04070f", fog: [45, 240], lamp: "#dfe9ff", bloom: 0.9, air: { mist: 0.1, dust: 0.35, fall: 0.1, clouds: 0.15, wet: 0.05 } }),
  // Violet dusk, hazy.
  "resume-analyzer": grade({ exposure: 0, tint: [1.04, 0.95, 1.06], horizon: "#1e1626", zenith: "#07050d", fog: [18, 190], lamp: "#f0d8ff", bloom: 1.1, air: { mist: 0.45, dust: 0.6, fall: 0.1, clouds: 0.55, wet: 0.2 } }),
  // Sodium street light in the rain.
  "vehicle-counter": grade({ exposure: 0.05, tint: [1.1, 1, 0.88], horizon: "#2a1c10", zenith: "#070503", fog: [14, 160], lamp: "#ffb35c", bloom: 1.2, air: { mist: 0.6, dust: 1, fall: 4, clouds: 0.85, wet: 0.9 } }),
  // Fluorescent.
  "pit-lane": grade({ exposure: 0.1, tint: [0.94, 1.05, 1], horizon: "#12201c", zenith: "#030806", fog: [30, 220], lamp: "#e6fff4", bloom: 1, air: { mist: 0.2, dust: 0.5, fall: 0.1, clouds: 0.5, wet: 0.3 } }),
  // Golden hour, like the photos.
  paddock: grade({ exposure: 0.1, tint: [1.08, 1, 0.92], horizon: "#3a2416", zenith: "#0b0710", fog: [35, 240], lamp: "#ffd08a", bloom: 1.1, air: { mist: 0.35, dust: 0.7, fall: 0.05, clouds: 0.4, wet: 0.1 } }),
  // Night, lifted.
  contact: grade({ exposure: 0.15, tint: [1, 1, 1], horizon: "#1a1d26", zenith: "#05070d", fog: [30, 240], lamp: "#ffe2b0", bloom: 1, air: { mist: 0.2, dust: 0.4, fall: 0.1, clouds: 0.25, wet: 0.15 } }),
};

const ids = lap.stops.map((s) => s.id) as StopId[];

/** How far either side of a chapter line the moods blend, in each chapter's own progress: half, so a mood
    peaks at its chapter's middle and is always on its way to the next (the reference's interpolated
    scene index), never parked and then switched. */
const BLEND = 0.5;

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
  bloom: mix(a.bloom, b.bloom, k),
  lamp: mix3(a.lamp, b.lamp, k),
  air: {
    mist: mix(a.air.mist, b.air.mist, k),
    dust: mix(a.air.dust, b.air.dust, k),
    fall: mix(a.air.fall, b.air.fall, k),
    clouds: mix(a.air.clouds, b.air.clouds, k),
    wet: mix(a.air.wet, b.air.wet, k),
  },
});

const smooth = (x: number) => x * x * (3 - 2 * x);

/** The mood at lap progress t: its own chapter's at the chapter's middle, and otherwise the two chapters
    either side of the nearest line blended (`blend` is how far towards `to`: 0.5 on the line). */
export function gradeAt(t: number): { from: StopId; to: StopId; blend: number; grade: Grade } {
  const { index, local } = chapterAt(t);
  const id = ids[index];
  const between = (from: number, x: number) => {
    const blend = smooth((x + 1) / 2);
    return { from: ids[from], to: ids[from + 1], blend, grade: mixGrade(GRADES[ids[from]], GRADES[ids[from + 1]], blend) };
  };
  // Within a hair of the middle, the chapter's own mood: progress read back from t isn't exact.
  const EPS = 1e-9;
  if (index < ids.length - 1 && local > 1 - BLEND + EPS) return between(index, (local - 1) / BLEND);
  if (index > 0 && local < BLEND - EPS) return between(index - 1, local / BLEND);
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
