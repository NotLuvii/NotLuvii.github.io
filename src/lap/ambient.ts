import { isLight, type Tier } from "./tier";

/* The lap's life at rest: how often it draws when nothing scrolls, and the camera's breathing. A reader
   parked on a chapter still sees the light run along the car, smoothly: at 60 frames a second, half a 120 Hz
   screen's, and at 30 on the light tiers. */

/** The light tiers' cap on every frame, a second. */
export const LIGHT_FPS = 30;
/** Frames a second when nothing scrolls. */
export const restFps = (tier: Tier) => (isLight(tier) ? LIGHT_FPS : 60);
/** A frame this close to the interval counts: screens tick a little early or late. */
export const SLACK_MS = 1;

/** At rest, drawing takes at most this share of the time: a device that holds 30 frames a second while
    moving (a frame every two 60 Hz refreshes) keeps them at rest; one that takes 80 ms a frame draws every
    160 ms, and the page stays responsive. */
export const REST_SHARE = 0.5;
/** The most one frame's cost counts for, in ms: a one-off stall (a texture upload, a busy tab) slows the
    resting frames to one a second at worst, and never stops them. */
const MAX_COST = 250;

/** Decides, frame by frame, whether to draw: "motion" (the camera moved, or something asked for a redraw)
    always draws, except on the light tiers, which never draw more than LIGHT_FPS a second; "ambient" (only
    time moved) draws at most restFps a second, and less on a device slow enough that resting would
    otherwise take more than REST_SHARE of the main thread. Report each drawn frame's cost with `cost`. */
export type FrameGate = { (now: number, want: "motion" | "ambient"): boolean; cost(ms: number): void };

export function frameGate(tier: Tier): FrameGate {
  const interval = 1000 / restFps(tier) - SLACK_MS;
  let last = -Infinity;
  let avg = NaN;
  const gate = ((now: number, want: "motion" | "ambient") => {
    if (want === "motion" && !isLight(tier)) {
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

/** How long the life at rest waits for the loading, in ms after the first frame: on a slow connection
    (or a request that never answers) the lap comes alive anyway, rather than sit still. */
export const REST_WAIT_MS = 8000;

/** Whether the life at rest may start: once the loading has settled (the models and the surfaces),
    so a weak device spends its first seconds on what it is fetching; or REST_WAIT_MS after the first frame. */
export function restReady(settled: boolean, sinceFirstFrameMs: number): boolean {
  return settled || sinceFirstFrameMs >= REST_WAIT_MS;
}
