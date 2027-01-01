import { type Camera, Vector3 } from "three";
import type { Vec3 } from "./keyframes";
import type { World } from "./set/world";

/* The labels that stand on the car: why a part is in front of a tool, and at the end every skill on the part
   that does its job. Each part has a dot on it, and each skill a line to its own, drawn for the camera as it is; pointing
   at one of the skills lifts its part a little. On a phone there is no room for them: the labels stand in the words. */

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

type Pin = { part: string; label: HTMLElement; /** None where one part is all there is. */ line?: SVGPathElement; dot: SVGCircleElement; x: number; y: number; /** Where its label stood when its line was drawn: the page it is on turns (pages.ts). */ box?: DOMRect };
type Board = { svg: SVGSVGElement; panel: HTMLElement; pins: Pin[]; live: boolean };
let boards: Board[] | undefined;
/** The part whose label is pointed at, and how far each has been lifted (0–1). */
let pointed = "";
const lifted: Record<string, number> = {};

const find = (): Board[] =>
  [...document.querySelectorAll<SVGSVGElement>("[data-leaders]")].map((svg) => {
    const panel = svg.closest<HTMLElement>(".panel")!;
    const lines = [...svg.querySelectorAll("path")];
    const dots = [...svg.querySelectorAll("circle")];
    const labels = [...panel.querySelectorAll<HTMLElement>("[data-part]")];
    if (labels.length > 1)
      for (const label of labels) {
        label.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && (pointed = label.dataset.part!));
        label.addEventListener("pointerleave", () => (pointed = ""));
      }
    return { svg, panel, live: false, pins: labels.map((label, i) => ({ part: label.dataset.part!, label, line: lines[i], dot: dots[i], x: NaN, y: NaN })) };
  });

/** How far each part is held up by the pointer, `dt` seconds on, and whether any is still on its way;
    undefined when none is. */
export function lift(dt: number): { parts: Record<string, number>; moving: boolean } | undefined {
  let moving = false;
  if (pointed) lifted[pointed] ??= 0;
  for (const part of Object.keys(lifted)) {
    const to = part === pointed ? 1 : 0;
    if (lifted[part] !== to) moving = true;
    lifted[part] += (to - lifted[part]) * (1 - Math.exp(-9 * Math.min(dt, 0.1)));
    if (Math.abs(to - lifted[part]) < 0.004) lifted[part] = to;
    if (lifted[part] === 0) delete lifted[part];
  }
  return moving || Object.keys(lifted).length ? { parts: lifted, moving } : undefined;
}

/** Draws the lines for the camera as the lap has just drawn it, in the panels on show. */
export function updatePins(camera: Camera, world: World, canvas: HTMLElement): void {
  boards ??= find();
  for (const b of boards) {
    b.live = !b.panel.hasAttribute("data-off") && b.svg.getClientRects().length > 0;
    if (!b.live) continue;
    // The canvas's own size: the window's takes in the scrollbar.
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const boxes = b.pins.map((p) => p.label.getBoundingClientRect());
    b.pins.forEach((p, i) => {
      const at = world.part(p.part);
      const s = at && toScreen(at, camera, w, h);
      for (const e of [p.line, p.dot]) if (e) e.style.display = s?.front ? "" : "none";
      const still = p.box && Math.abs(boxes[i].left - p.box.left) + Math.abs(boxes[i].top - p.box.top) + Math.abs(boxes[i].right - p.box.right) <= 0.3;
      if (!s?.front || (still && Math.abs(s.x - p.x) <= 0.3 && Math.abs(s.y - p.y) <= 0.3)) return;
      [p.x, p.y, p.box] = [s.x, s.y, boxes[i]];
      p.line?.setAttribute("d", leader(boxes[i], s));
      p.dot.setAttribute("cx", s.x.toFixed(1));
      p.dot.setAttribute("cy", s.y.toFixed(1));
    });
  }
}

/** Each drawn label's part, and where its dot is on screen (for the tests). */
export function pinState(): { name: string; x: number; y: number }[] {
  return (boards ?? []).filter((b) => b.live).flatMap((b) => b.pins.filter((p) => p.dot.style.display !== "none").map((p) => ({ name: p.part, x: p.x, y: p.y })));
}
