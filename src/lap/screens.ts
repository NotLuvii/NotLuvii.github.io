import type { Form, View } from "../sequence";
import { projectAt } from "./projects";
import { isLight, type Tier } from "./tier";

/* The recordings on the lap's screens: which part of each chapter plays them, which frame shows when,
   which part of a frame fills a screen, and how big the screens' canvases are. Pure; the screens
   themselves (set/screens.ts) load after the first chapter's parts. */

export type ToolStop = "f1-simulator" | "lap-delta" | "vehicle-counter" | "pit-lane";

/** Where each sector's recording plays, in its chapter's local progress: from the camera's swing to its part, through
    the panel that says what the tool does. */
export const READING: Record<Exclude<ToolStop, "pit-lane">, [number, number]> = {
  "f1-simulator": [0.35, 0.6],
  "lap-delta": [0.35, 0.6],
  "vehicle-counter": [0.35, 0.6],
};
/** The pit lane's three projects share a recording, a moment each: where in its own share of the lane each plays, once
    the camera has swung from the whole car to its part. */
export const PIT_READ: [number, number] = [0.52, 0.745];

/** The recording's frame at local progress `local`: the first before the window, the last after it. */
export function frameAt(local: number, window: [number, number], frames: number): number {
  const f = Math.min(1, Math.max(0, (local - window[0]) / (window[1] - window[0])));
  return Math.round(f * (frames - 1));
}

/** The frame a stop's screen shows at local progress `local`. */
export function screenFrame(stop: ToolStop, local: number, form: Pick<Form, "frames" | "moments">): number {
  if (stop !== "pit-lane") return frameAt(local, READING[stop], form.frames);
  const n = form.moments.length;
  const k = projectAt(local, n);
  const [a, b] = form.moments[k];
  return a + frameAt(local * n - k, PIT_READ, b - a);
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

/** A screen's canvas in pixels, the shape of every LED wall. Half size on low. */
export function canvasSize(tier: Tier): [number, number] {
  const k = isLight(tier) ? 1 : 2;
  return [512 * k, 320 * k];
}
