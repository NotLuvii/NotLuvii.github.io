import type { StopId } from "../chapters";
import { chapterAt } from "../chapters";
import { lap } from "../../content";
import type { Vec3 } from "../keyframes";

/** A chapter's finish, applied in linear light before tone mapping. Its light and colour come from its set
    (src/lap/set/sets.ts); this only settles how the picture prints. */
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
  /** Multiplies the bloom's strength. */
  bloom: number;
  /** The colour of the flash when a long jump cuts. */
  lamp: Vec3;
};

export const NEUTRAL: Grade = { exposure: 0, contrast: 1, saturation: 1, lift: [0, 0, 0], gain: [1, 1, 1], tint: [1, 1, 1], bloom: 1, lamp: [1, 0.9, 0.8] };

export const GRADES: Record<StopId, Grade> = {
  grid: { ...NEUTRAL, contrast: 1.08, saturation: 0.88, bloom: 1.1, lamp: [1, 0.12, 0.05] },
  "scam-detection": { ...NEUTRAL, contrast: 1.08, saturation: 0.88, lamp: [1, 0.7, 0.05] },
  "resume-analyzer": { ...NEUTRAL, contrast: 1.06, saturation: 0.88, lamp: [0.1, 0.35, 1] },
  "vehicle-counter": { ...NEUTRAL, contrast: 1.06, saturation: 0.88, lamp: [0.05, 1, 0.35] },
  "pit-lane": { ...NEUTRAL, contrast: 1.06, saturation: 0.88, lamp: [0.6, 0.15, 1] },
  paddock: { ...NEUTRAL, contrast: 1.04, saturation: 0.94, bloom: 0.12, lamp: [1, 1, 1] },
  contact: { ...NEUTRAL, contrast: 1.06, saturation: 0.88, bloom: 1.2, lamp: [1, 0.4, 0.1] },
};

/** The finish at lap progress t; with ?grade=none, none. It changes with the set, inside the light between
    two chapters. */
export function gradeFor(t: number, mode?: "none"): Grade {
  return mode === "none" ? NEUTRAL : GRADES[lap.stops[chapterAt(t).index].id];
}
