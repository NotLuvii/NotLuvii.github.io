import type { View } from "../sequence";
import type { Tier } from "./tier";

/* The recordings on the lap's screens: which part of each chapter plays them, which frame shows when,
   which part of a frame fills a screen, and how big the screens' canvases are. Pure; the screens
   themselves (world/screens.ts) load after the first chapter's parts. */

export type ToolStop = "scam-detection" | "resume-analyzer" | "vehicle-counter";

/** Where each tool's landmark fills the reading shot, in its chapter's local progress: from the shot's
    first keyframe until just before the camera turns away, so the last frame holds a moment in view. */
export const READING: Record<ToolStop, [number, number]> = { "scam-detection": [0.38, 0.66], "resume-analyzer": [0.36, 0.62], "vehicle-counter": [0.38, 0.64] };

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

/** A face's canvas in pixels: a 16:9 screen, or the camera bridge's 12 × 2.2 m strip. Half size on low. */
export function canvasSize(face: "screen" | "strip", tier: Tier): [number, number] {
  const k = tier === "low" ? 1 : 2;
  return face === "screen" ? [512 * k, 288 * k] : [512 * k, 94 * k];
}
