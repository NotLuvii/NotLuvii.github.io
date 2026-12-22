import type { View } from "../sequence";
import { PROJECTS } from "./projects";
import { isLight, type Tier } from "./tier";

/* The recordings on the lap's screens: which part of each chapter plays them, which frame shows when,
   which part of a frame fills a screen, and how big the screens' canvases are. Pure; the screens
   themselves (set/screens.ts) load after the first chapter's parts. */

export type ToolStop = "scam-detection" | "resume-analyzer" | "vehicle-counter" | "pit-lane";

/** Where each recording plays, in its chapter's local progress: from the light clearing until just before
    its screen leaves the shot. The F1 race has the pit lane's first project to itself. */
export const READING: Record<ToolStop, [number, number]> = {
  "scam-detection": [0.1, 0.62],
  "resume-analyzer": [0.1, 0.62],
  "vehicle-counter": [0.1, 0.8],
  "pit-lane": [0.02, 1.1 / PROJECTS.length],
};

/** The recording's frame at local progress `local`: the first before the window, the last after it. */
export function frameAt(local: number, window: [number, number], frames: number): number {
  const f = Math.min(1, Math.max(0, (local - window[0]) / (window[1] - window[0])));
  return Math.round(f * (frames - 1));
}

/** The source rectangle that fills a face of `aspect` (w/h) without stretching: `view` (or the whole
    frame) grown to the face's shape about its centre, then moved to lie inside the frame. */
export function coverRect(frame: [number, number], view: View | null, aspect: number): View {
  const [fw, fh] = frame;
  const [vx, vy, vw, vh] = view ?? [0, 0, fw, fh];
  // Grow the short side to the face's shape, then shrink both if that outgrew the frame.
  let w = Math.max(vw, vh * aspect);
  let h = w / aspect;
  const fit = Math.min(1, fw / w, fh / h);
  w *= fit;
  h *= fit;
  const cx = vx + vw / 2;
  const cy = vy + vh / 2;
  const x = Math.min(Math.max(0, cx - w / 2), fw - w);
  const y = Math.min(Math.max(0, cy - h / 2), fh - h);
  return [x, y, w, h];
}

/** A screen's canvas in pixels, the shape of its LED wall. Half size on low. */
export function canvasSize(stop: ToolStop, tier: Tier): [number, number] {
  const k = isLight(tier) ? 1 : 2;
  return stop === "vehicle-counter" || stop === "pit-lane" ? [512 * k, 288 * k] : [512 * k, 320 * k];
}
