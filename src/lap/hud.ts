import { lap } from "../content";
import { circuit } from "./circuit";
import type { Pose } from "./keyframes";

/* The HUD: the chapter counter, the track map's marker and current stop, and the speed readout. Text
   is written only when it changes, and the speed at most ten times a second, so a still reader costs
   no layout work. */

/** "Grid · 1 / 7", "Sector 1 · 2 / 7", … */
export const counterText = (index: number) => `${lap.stops[index].label} · ${index + 1} / ${lap.stops.length}`;

type Point = [number, number];

/** Fits an outline (x, z pairs) into a size × size square, inside `pad`, keeping its shape and centring
    it. `d` is the closed SVG path through the points; `project` places any other point on the same map. */
export function mapPath(points: Point[], size: number, pad: number): { d: string; project(p: Point): Point } {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const scale = (size - 2 * pad) / Math.max(x1 - x0, y1 - y0, 1e-9);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const project = ([x, y]: Point): Point => [size / 2 + (x - cx) * scale, size / 2 + (y - cy) * scale];
  const d = points.map((p, i) => `${i ? "L" : "M"}${project(p).map((v) => v.toFixed(1)).join(" ")}`).join("") + "Z";
  return { d, project };
}

/** Lap progress per second → km/h. A steady scroll through one chapter (a seventh of the lap) in 4 s
    reads 200 km/h; the readout tops out at 360. */
export const KMH_PER_PROGRESS = 200 / (1 / lap.stops.length / 4);
export function kmh(velocity: number): number {
  const v = Math.abs(velocity);
  if (Number.isNaN(v)) return 0;
  return Math.min(360, Math.round(v * KMH_PER_PROGRESS));
}

const MAP_SIZE = 160;
const MAP_PAD = 12;
const SVG = "http://www.w3.org/2000/svg";

type Hud = {
  counter: HTMLElement | null;
  links: HTMLElement[];
  speed: HTMLElement | null;
  marker: SVGCircleElement | null;
  project: (p: Point) => Point;
  index: number;
  kmh: number;
  wrote: number;
  mx: number;
  my: number;
};
let hud: Hud | undefined;

/** Draws the circuit on the map and finds the HUD's elements, once. */
function mount(): Hud {
  const outline: Point[] = Array.from({ length: 360 }, (_, i) => {
    const p = circuit.at(i / 360, 0, 0);
    return [p[0], p[2]];
  });
  const { d, project } = mapPath(outline, MAP_SIZE, MAP_PAD);
  const svg = document.querySelector<SVGSVGElement>("[data-map]");
  let marker: SVGCircleElement | null = null;
  if (svg) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    path.setAttribute("class", "map-outline");
    marker = document.createElementNS(SVG, "circle");
    marker.setAttribute("class", "map-marker");
    marker.setAttribute("r", "4");
    svg.replaceChildren(path, marker);
  }
  return {
    counter: document.querySelector("[data-counter]"),
    links: [...document.querySelectorAll<HTMLElement>("[data-stop-link]")],
    speed: document.querySelector("[data-speed-value]"),
    marker,
    project,
    index: -1,
    kmh: -1,
    wrote: -Infinity,
    mx: NaN,
    my: NaN,
  };
}

/** Brings the HUD up to date with the lap: `index` is the chapter on screen, `pose` where the camera is,
    `velocity` the lap's progress per second. */
export function updateHud(state: { index: number; pose: Pose; velocity: number }, now = performance.now()): void {
  hud ??= mount();
  if (state.index !== hud.index) {
    hud.index = state.index;
    if (hud.counter) hud.counter.textContent = counterText(state.index);
    hud.links.forEach((a, i) => (i === state.index ? a.setAttribute("aria-current", "step") : a.removeAttribute("aria-current")));
  }
  if (hud.marker) {
    const [x, y] = hud.project([state.pose.pos[0], state.pose.pos[2]]).map((v) => Math.min(MAP_SIZE, Math.max(0, v)));
    if (Math.abs(x - hud.mx) > 0.05 || Math.abs(y - hud.my) > 0.05 || Number.isNaN(hud.mx)) {
      hud.mx = x;
      hud.my = y;
      hud.marker.setAttribute("cx", x.toFixed(1));
      hud.marker.setAttribute("cy", y.toFixed(1));
    }
  }
  const k = kmh(state.velocity);
  if (k !== hud.kmh && now - hud.wrote >= 100) {
    hud.kmh = k;
    hud.wrote = now;
    if (hud.speed) hud.speed.textContent = String(k);
  }
}
