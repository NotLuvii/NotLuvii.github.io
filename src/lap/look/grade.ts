import type { Vec3 } from "../keyframes";

/** A chapter's colour grade (spec 6.4): applied in linear light before tone mapping, plus the fog and the
    sky it sets in the scene. */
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
  fog: { color: string; near: number; far: number };
  sky: { zenith: string; horizon: string };
};

/** The grid's night as Phase 3 drew it: a grade that changes nothing. */
export const NEUTRAL: Grade = {
  exposure: 0,
  contrast: 1,
  saturation: 1,
  lift: [0, 0, 0],
  gain: [1, 1, 1],
  tint: [1, 1, 1],
  fog: { color: "#1a1d26", near: 30, far: 240 },
  sky: { zenith: "#05070d", horizon: "#1a1d26" },
};
