import { lap, pit } from "../content";
import { chapterAt } from "./chapters";
import { projectAt } from "./projects";

/* The strip along the foot of the screen: a bar for each stop that fills as it is driven, the current one's
   name over it, and the speed, while there is any. Text is written only when it changes, and the speed at most ten times a
   second, so a still reader costs no layout work. */

/** Lap progress per second → km/h. A steady scroll through one chapter (a seventh of the lap) in 4 s
    reads 200 km/h; the readout tops out at 360. */
export const KMH_PER_PROGRESS = 200 / (1 / lap.stops.length / 4);
/** From here up the readout shows (km/h): at rest there is no speed to read. */
export const MOVES = 12;
export function kmh(velocity: number): number {
  const v = Math.abs(velocity);
  if (Number.isNaN(v)) return 0;
  return Math.min(360, Math.round(v * KMH_PER_PROGRESS));
}

/** How full each stop's bar is at lap progress t: whole behind, empty ahead, to the nearest hundredth. */
export function fills(t: number): number[] {
  const { index, local } = chapterAt(t);
  return lap.stops.map((_, i) => (i < index ? 1 : i > index ? 0 : Math.round(local * 100) / 100));
}

type Hud = { links: HTMLElement[]; speed: HTMLElement | null; index: number; filled: number[]; kmh: number; wrote: number; project?: string };
let hud: Hud | undefined;

/** Brings the strip up to date with the lap: `index` is the chapter on screen, `t` the lap's progress,
    `velocity` that progress per second. */
export function updateHud(state: { index: number; t: number; velocity: number; car?: number }, now = performance.now()): void {
  hud ??= { links: [...document.querySelectorAll<HTMLElement>("[data-stop-link]")], speed: document.querySelector("[data-speed-value]"), index: -1, filled: [], kmh: -1, wrote: -Infinity };
  if (state.index !== hud.index) {
    hud.index = state.index;
    document.documentElement.dataset.at = lap.stops[state.index].id;
    hud.links.forEach((a, i) => (i === state.index ? a.setAttribute("aria-current", "step") : a.removeAttribute("aria-current")));
  }
  // The pit lane's projects have a colour each.
  const { index, local } = chapterAt(state.t);
  const project = lap.stops[index].id === "pit-lane" ? pit[projectAt(local)].id : undefined;
  if (project !== hud.project) {
    hud.project = project;
    if (project) document.documentElement.dataset.project = project;
    else delete document.documentElement.dataset.project;
  }
  const filled = fills(state.t);
  hud.links.forEach((a, i) => filled[i] !== hud!.filled[i] && a.style.setProperty("--driven", String(filled[i])));
  hud.filled = filled;
  // The car's own speed, as it drives to the next section and when it is sent off at the finish.
  const k = Math.max(kmh(state.velocity), Math.round(state.car ?? 0));
  if (k !== hud.kmh && now - hud.wrote >= 100) {
    hud.kmh = k;
    hud.wrote = now;
    if (hud.speed) hud.speed.textContent = String(k);
    hud.speed?.parentElement?.toggleAttribute("data-moves", k >= MOVES);
  }
}
