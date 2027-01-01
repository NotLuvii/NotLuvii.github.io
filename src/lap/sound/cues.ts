import { chapterAt, globalT, type StopId } from "../chapters";
import { catchAt, touchAt } from "../look/passage";
import { isCut } from "../look/warp";
import { projectAt } from "../projects";
import { pitRead } from "../screens";
import { STOP_IDS } from "./mix";

/* The lap's moments that sound (spec 5.7), found between two points of the lap. Pure. */

export type Cue = "sector" | "verdict" | "garage" | "finish" | "light" | "launch" | "drop";

/** The finish's moments between two of its frames: a lamp lit, the car sent off. */
export function finishCues(from: { lit: number; gone: number }, to: { lit: number; gone: number }): Cue[] {
  if (to.gone > 0) return from.gone > 0 ? [] : ["launch"];
  return from.gone === 0 && to.lit > from.lit ? ["light"] : [];
}

/** Stops the car comes to without a sound of its own: in the paddock there is only its music, and at the finish the road
    comes up to it. */
const SOFT = new Set<StopId>(["paddock", "contact"]);
/** Where the car comes down: caught in the air (set/bounce.ts), or on its wheels (set/landing.ts). */
const downAt = (t: number) => (catchAt(t).line === undefined ? touchAt(t) : catchAt(t));
/** The car coming down between lap progress `from` and `to`: only going forward, and not by a cut. */
export function catchCue(from: number, to: number): Cue[] {
  if (to <= from || isCut(from, to)) return [];
  const [was, now] = [downAt(from), downAt(to)];
  return now.line !== undefined && now.line === was.line && was.x < 0 && now.x >= 0 && !SOFT.has(STOP_IDS[now.line]) ? ["drop"] : [];
}

/** The frame of the pit lane's recording where the scam detector's verdict lands (its manifest's
    result.scam.at), of the 23 of its moment. */
const VERDICT: [number, number] = [11, 23];
/** Where that is, in the pit lane's local progress. */
export const VERDICT_LOCAL = pitRead(0)[0] + ((VERDICT[0] - 0.5) / (VERDICT[1] - 1)) * (pitRead(0)[1] - pitRead(0)[0]);

const PIT = STOP_IDS.indexOf("pit-lane");
const LAST = STOP_IDS.length - 1;

/** The moments between lap progress `from` and `to` (one frame's move), in the order they sound:
    - "sector" once for any chapter line crossed, either way, cut or not;
    - "finish" arriving at the finish (by a cut too);
    - going forward and not by a cut: "verdict" passing the verdict's frame, "garage" arriving at a project's screen.
    `projects` is how many there are. */
export function cuesBetween(from: number, to: number): Cue[] {
  if (from === to) return [];
  const a = chapterAt(from);
  const b = chapterAt(to);
  const cues: Cue[] = [];
  if (a.index !== b.index) cues.push("sector");
  if (to > from && !isCut(from, to)) {
    const verdict = globalT(PIT, VERDICT_LOCAL);
    if (from < verdict && to >= verdict) cues.push("verdict");
    if (b.index === PIT) {
      const g = projectAt(b.local);
      const was = a.index === PIT ? projectAt(a.local) : -1;
      if (g >= 0 && g !== was) cues.push("garage");
    }
  }
  if (b.index === LAST && a.index !== LAST) cues.push("finish");
  return cues;
}
