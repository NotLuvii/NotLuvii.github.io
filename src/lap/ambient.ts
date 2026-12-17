import type { Tier } from "./tier";

/* The lap's life at rest: how often it draws when nothing scrolls, and the camera's breathing. A reader
   parked on a chapter still sees the grain, the dust and the mist move, at a film's pace rather than the
   screen's, so resting costs a quarter of a 120 Hz screen's frames. */

/** Frames a second when nothing moves, on every tier; and the low tier's cap on every frame. */
export const AMBIENT_FPS = 30;
/** A frame this close to the interval counts: screens tick a little early or late. */
const SLACK_MS = 1;

/** At rest, drawing takes at most this share of the main thread: on a device that takes 80 ms a frame,
    resting frames come every 320 ms, and the page stays responsive. */
export const REST_SHARE = 0.25;
/** The most one frame's cost counts for, in ms: a one-off stall (a texture upload, a busy tab) slows the
    resting frames to one a second at worst, and never stops them. */
const MAX_COST = 250;

/** Decides, frame by frame, whether to draw: "motion" (the camera moved, or something asked for a redraw)
    always draws, except on the low tier, which never draws more than AMBIENT_FPS a second; "ambient" (only
    time moved) draws at most AMBIENT_FPS a second, and less on a device slow enough that resting would
    otherwise take more than REST_SHARE of the main thread. Report each drawn frame's cost with `cost`. */
export type FrameGate = { (now: number, want: "motion" | "ambient"): boolean; cost(ms: number): void };

export function frameGate(tier: Tier): FrameGate {
  const interval = 1000 / AMBIENT_FPS - SLACK_MS;
  let last = -Infinity;
  let avg = NaN;
  const gate = ((now: number, want: "motion" | "ambient") => {
    if (want === "motion" && tier !== "low") {
      last = now;
      return true;
    }
    const wait = want === "ambient" && avg > 0 ? Math.max(interval, avg / REST_SHARE - SLACK_MS) : interval;
    if (now - last < wait) return false;
    last = now;
    return true;
  }) as FrameGate;
  gate.cost = (sample) => {
    const ms = Math.min(sample, MAX_COST);
    avg = Number.isNaN(avg) ? ms : avg + 0.3 * (ms - avg);
  };
  return gate;
}

/** What a drawn frame cost, in ms: its own CPU time, or, when the GPU is the slow part (its work only
    shows as the next frame arriving late), how late the next frame came past the screen's refresh. */
export function frameCost(cpuMs: number, intervalAfterMs: number, refreshMs: number): number {
  return Math.max(cpuMs, intervalAfterMs - refreshMs, 0);
}

const TAU = Math.PI * 2;

/** A hand-held camera's slow drift, in the pointer sway's units (1 = 1.5°): sums of slow sines at unrelated
    frequencies, so it never visibly repeats. Under 0.1 (0.15°) each way. */
export function breath(time: number): { x: number; y: number } {
  return {
    x: 0.05 * Math.sin(TAU * 0.11 * time + 1.3) + 0.03 * Math.sin(TAU * 0.23 * time + 0.4) + 0.015 * Math.sin(TAU * 0.57 * time + 2.1),
    y: 0.04 * Math.sin(TAU * 0.13 * time) + 0.025 * Math.sin(TAU * 0.29 * time + 1.7) + 0.012 * Math.sin(TAU * 0.61 * time + 0.9),
  };
}
