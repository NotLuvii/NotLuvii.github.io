import { chapterAt, globalT } from "../chapters";
import { isCut } from "../look/warp";
import { projectAt } from "../projects";
import { READING } from "../screens";
import { STOP_IDS } from "./mix";

/* The lap's moments that sound (spec 5.7), found between two points of the lap. Pure. */

export type Cue = "lights" | "sector" | "verdict" | "garage" | "finish" | "light" | "launch";

/** The finish's moments between two of its frames: a lamp lit, the car sent off. */
export function finishCues(from: { lit: number; gone: number }, to: { lit: number; gone: number }): Cue[] {
  if (to.gone > 0) return from.gone > 0 ? [] : ["launch"];
  return from.gone === 0 && to.lit > from.lit ? ["light"] : [];
}

/** Where, in Sector 1's local progress, the scam detector's verdict lands on its screen: the start of the
    desktop recording's second moment (frame 36 of 74) within the screen's reading window. */
export const VERDICT_LOCAL = READING["scam-detection"][0] + (36 / 73) * (READING["scam-detection"][1] - READING["scam-detection"][0]);

const SCAM = STOP_IDS.indexOf("scam-detection");
const PIT = STOP_IDS.indexOf("pit-lane");
const LAST = STOP_IDS.length - 1;

/** The moments between lap progress `from` and `to` (one frame's move), in the order they sound:
    - "sector" once for any chapter line crossed, either way, cut or not;
    - "lights" arriving back at the grid, "finish" arriving at the finish (by a cut too);
    - going forward and not by a cut: "verdict" passing the verdict's frame, "garage" arriving at a project's board.
    `projects` is how many there are. */
export function cuesBetween(from: number, to: number, projects: number): Cue[] {
  if (from === to) return [];
  const a = chapterAt(from);
  const b = chapterAt(to);
  const cues: Cue[] = [];
  if (a.index !== b.index) cues.push("sector");
  if (b.index === 0 && a.index !== 0) cues.push("lights");
  if (to > from && !isCut(from, to)) {
    const verdict = globalT(SCAM, VERDICT_LOCAL);
    if (from < verdict && to >= verdict) cues.push("verdict");
    if (b.index === PIT) {
      const g = projectAt(b.local, projects);
      const was = a.index === PIT ? projectAt(a.local, projects) : -1;
      if (g >= 0 && g !== was) cues.push("garage");
    }
  }
  if (b.index === LAST && a.index !== LAST) cues.push("finish");
  return cues;
}
