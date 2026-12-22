import { type Camera, Vector3 } from "three";
import { about } from "../content";
import type { Vec3 } from "./keyframes";
import type { World } from "./set/world";

/* The skills on the open car: each group of them stands in a corner of the screen, with a line from it to
   the part of the car it goes with. On a phone the corners are too close together: they stand in a list,
   without lines. */

/** The part each group's line goes to, in the order src/content.ts lists them: the front of the car for the
    front end, the engine for the data, the intake for what comes in from outside, and for how it is all put
    together, a wheel. */
export const PARTS = ["front-wing", "engine", "cover", "wheel-rear-right"];

/** A world point in CSS pixels, and whether it is in front of the camera. */
export function toScreen(p: Vec3, camera: Camera, width: number, height: number): { x: number; y: number; front: boolean } {
  const v = new Vector3(...p);
  const front = v.clone().applyMatrix4(camera.matrixWorldInverse).z < 0;
  v.project(camera);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, front };
}

/** A leader from a label's box to a point: out from the side that faces it, along, and then to it. */
export function leader(box: { left: number; right: number; top: number; bottom: number }, to: { x: number; y: number }): string {
  // One that stands over the label, or under it: straight up, or down, to it.
  if (to.x > box.left - 10 && to.x < box.right + 10) return `M${to.x.toFixed(1)} ${(to.y < box.top ? box.top - 8 : box.bottom + 8).toFixed(1)}L${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
  const y = Math.min(box.bottom, Math.max(box.top, box.top + 14));
  const right = to.x > (box.left + box.right) / 2;
  const x = right ? box.right + 10 : box.left - 10;
  const elbow = x + (to.x - x) * 0.45;
  return `M${x.toFixed(1)} ${y.toFixed(1)}L${elbow.toFixed(1)} ${y.toFixed(1)}L${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
}

type Pin = { name: string; label: HTMLElement; line: SVGPathElement; dot: SVGCircleElement; x: number; y: number };
let found: { svg: SVGSVGElement; panel: HTMLElement; pins: Pin[] } | null | undefined;
let live = false;

function find() {
  const svg = document.querySelector<SVGSVGElement>("[data-leaders]");
  if (!svg) return null;
  const lines = [...svg.querySelectorAll("path")];
  const dots = [...svg.querySelectorAll("circle")];
  return {
    svg,
    panel: svg.closest<HTMLElement>(".panel")!,
    pins: [...document.querySelectorAll<HTMLElement>("[data-skill]")].map((label, i) => ({ name: about.skills[i].group, label, line: lines[i], dot: dots[i], x: NaN, y: NaN })),
  };
}

/** Draws the lines for the camera as the lap has just drawn it, while the skills are on show. */
export function updatePins(camera: Camera, world: World, canvas: HTMLElement): void {
  if (found === undefined) found = find();
  if (!found) return;
  live = !found.panel.hasAttribute("data-off") && found.svg.getClientRects().length > 0;
  if (!live) return;
  // The canvas's own size: the window's takes in the scrollbar.
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  const boxes = found.pins.map((p) => p.label.getBoundingClientRect());
  found.pins.forEach((p, i) => {
    const at = world.part(PARTS[i]);
    const s = at && toScreen(at, camera, w, h);
    p.line.style.display = p.dot.style.display = s?.front ? "" : "none";
    if (!s?.front || (Math.abs(s.x - p.x) <= 0.3 && Math.abs(s.y - p.y) <= 0.3)) return;
    [p.x, p.y] = [s.x, s.y];
    p.line.setAttribute("d", leader(boxes[i], s));
    p.dot.setAttribute("cx", s.x.toFixed(1));
    p.dot.setAttribute("cy", s.y.toFixed(1));
  });
}

/** Each group's name, where its line ends on screen, and whether it is drawn (for the tests). */
export function pinState(): { name: string; x: number; y: number; shown: boolean }[] {
  return (found?.pins ?? []).map((p) => ({ name: p.name, x: p.x, y: p.y, shown: live && p.line.style.display !== "none" }));
}
