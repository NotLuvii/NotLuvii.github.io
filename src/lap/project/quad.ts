/* The recording comes forward from the screen that hangs behind the car: from where its four corners are seen, to a
   rectangle on the page. Only the numbers. */

export type Point = [x: number, y: number];
export type Rect = { x: number; y: number; w: number; h: number };
/** Four corners from the top left, round. */
export type Quad = [Point, Point, Point, Point];

export const cornersOf = ({ x, y, w, h }: Rect): Quad => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export const between = (a: Quad, b: Quad, k: number): Quad => a.map((p, i) => [p[0] + (b[i][0] - p[0]) * k, p[1] + (b[i][1] - p[1]) * k]) as Quad;

/** The `matrix3d` that takes a `w` × `h` box at the page's top left (transform-origin 0 0) to those corners. */
export function matrixTo(w: number, h: number, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Quad): string {
  // The unit square to a quadrilateral (Heckbert).
  const [dx1, dx2, sx] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3];
  const [dy1, dy2, sy] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const k = (dx1 * sy - sx * dy1) / det;
  const m = [
    [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w],
    [(x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h],
    [0, 0, 1, 0],
    [x0, y0, 0, 1],
  ];
  return `matrix3d(${m.flat().map((v) => +v.toFixed(9)).join(",")})`;
}

/** The room a recording of `form` has once it is forward: all of it, in the middle, with its caption under it. One as
    tall as a phone fills the phone's width, and goes on under its caption. */
export function roomFor(form: { width: number; height: number }, screen: { w: number; h: number; head: number; foot: number }): Rect {
  const shape = form.width / form.height;
  if (shape < 1) return { x: 0, y: screen.head, w: screen.w, h: screen.w / shape };
  const tall = screen.h - screen.head - screen.foot;
  const w = Math.min(screen.w * 0.94, tall * shape);
  return { x: (screen.w - w) / 2, y: screen.head + (tall - w / shape) / 2, w, h: w / shape };
}
