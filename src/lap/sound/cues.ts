import { BEATS, chapterAt, globalT } from "../chapters";
import { isDrop } from "../look/passage";
import { isCut } from "../look/warp";
import { projectAt } from "../projects";
import { PIT_READ } from "../screens";
import { STOP_IDS } from "./mix";

/* The lap's moments that sound (spec 5.7), found between two points of the lap. Pure. */

export type Cue = "lights" | "sector" | "verdict" | "garage" | "finish" | "light" | "launch" | "drop" | "downshift";

/** The finish's moments between two of its frames: a lamp lit, the car sent off. */
export function finishCues(from: { lit: number; gone: number }, to: { lit: number; gone: number }): Cue[] {
  if (to.gone > 0) return from.gone > 0 ? [] : ["launch"];
  return from.gone === 0 && to.lit > from.lit ? ["light"] : [];
}

/** The car touching down between two frames: only going forward, into a landing that wasn't there. */
export const landingCue = (from: { t: number; since: number }, to: { t: number; since: number }): Cue[] =>
  to.t > from.t && Number.isNaN(from.since) && !Number.isNaN(to.since) ? ["drop"] : [];

/** The frame of the pit lane's recording where the scam detector's verdict lands (its manifest's
    result.scam.at), of the 23 of its moment. */
const VERDICT: [number, number] = [11, 23];
/** Where that is, in the pit lane's local progress. */
export const VERDICT_LOCAL = (PIT_READ[0] + ((VERDICT[0] - 0.5) / (VERDICT[1] - 1)) * (PIT_READ[1] - PIT_READ[0])) / BEATS["pit-lane"];

const PIT = STOP_IDS.indexOf("pit-lane");
const LAST = STOP_IDS.length - 1;

/** The moments between lap progress `from` and `to` (one frame's move), in the order they sound:
    - "sector" once for any chapter line crossed, either way, cut or not;
    - "lights" arriving back at the grid, "finish" arriving at the finish (by a cut too);
    - going forward and not by a cut: "verdict" passing the verdict's frame, "garage" arriving at a project's screen;
    - "downshift" crossing a line the car drives over.
    `projects` is how many there are. */
export function cuesBetween(from: number, to: number, projects: number): Cue[] {
  if (from === to) return [];
  const a = chapterAt(from);
  const b = chapterAt(to);
  const cues: Cue[] = [];
  if (a.index !== b.index) cues.push("sector");
  // Down through the gears, where the car drives in rather than drops.
  if (b.index > a.index && !isCut(from, to) && !isDrop(STOP_IDS[b.index])) cues.push("downshift");
  if (b.index === 0 && a.index !== 0) cues.push("lights");
  if (to > from && !isCut(from, to)) {
    const verdict = globalT(PIT, VERDICT_LOCAL);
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
