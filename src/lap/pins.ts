import { type Camera, Vector3 } from "three";
import { lap } from "../content";
import type { Vec3 } from "./keyframes";
import { LANDMARKS } from "./landmarks";
import { place } from "./world/placement";

/* Pins over the pit lane's garages: each names its project and opens its sheet. They are a pointer
   shortcut only (hidden from screen readers, out of the tab order): the list in the pit lane's panel is
   the way in for keyboards and screen readers. A pin shows in the pit lane and the chapters either side,
   in front of the camera, on screen, and wholly right of the panel's text. Pins move by transform alone,
   written only when they move more than half a pixel. */

/** A world point in CSS pixels, and whether it is in front of the camera and inside the viewport. */
export function toScreen(p: Vec3, camera: Camera, width: number, height: number): { x: number; y: number; front: boolean; inside: boolean } {
  const v = new Vector3(...p);
  const front = v.clone().applyMatrix4(camera.matrixWorldInverse).z < 0;
  v.project(camera);
  const x = ((v.x + 1) / 2) * width;
  const y = ((1 - v.y) / 2) * height;
  return { x, y, front, inside: front && x >= 0 && x <= width && y >= 0 && y <= height };
}

/** The garage model's open front, from its middle, and its roof's height (art/props.py). */
const FRONT = 7;
const ROOF = 6;
/** How far right of the opening's middle a pin hangs, as the reader sees it. At its stop a garage fills
    the frame and the panel's text covers the left of it, so a pin over the middle would meet the text. */
const RIGHT = 5;

/** Where each garage's pin hangs: over the right half of its opening, just above the roof. */
export const PIN_ANCHORS: { name: string; at: Vec3 }[] = LANDMARKS.filter((l) => l.kind === "garage").map((g) => {
  const { position, yaw } = place(g, "reader");
  // The model's front faces local −z, which `place` turns toward the camera that reads it; the reader's
  // right is then local −x.
  const at = new Vector3(-RIGHT, ROOF + 0.4, -FRONT).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(new Vector3(...position));
  return { name: g.label, at: [at.x, at.y, at.z] };
});

const PIT = lap.stops.findIndex((s) => s.id === "pit-lane");
/** Room kept between a label and the panel's text, in CSS pixels. */
export const GAP = 12;
/** The stem under a pin, down to its garage, in CSS pixels. */
const STEM = 12;
/** A pin shows only for a garage within this many metres of the camera: farther off, the garages are
    small and close together on screen, and their names would pile up. */
const FAR = 80;

let over: HTMLElement[] | undefined;
/** What a label over the scene must not sit under: the HUD's and the map's boxes, both drawn over it. */
export function overlays(): DOMRect[] {
  over ??= [...document.querySelectorAll<HTMLElement>(".hud, .map")];
  return over.map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
}

/** What the labels over the scene are placed against, measured once a frame before any of them moves:
    the viewport, the right edge of the panels' text on screen, and the HUD's and map's boxes. */
export type View = { width: number; height: number; textRight: number; covers: DOMRect[] };

/** Whether a label's box is wholly on screen, right of the panel's text, and clear of the HUD and the map. */
export function clear(left: number, top: number, w: number, h: number, view: View): boolean {
  return (
    left > view.textRight + GAP &&
    left + w < view.width &&
    top > 0 &&
    top + h < view.height &&
    !view.covers.some((r) => left < r.right && left + w > r.left && top < r.bottom && top + h > r.top)
  );
}

type Pin = { el: HTMLElement; x: number; y: number; shown: boolean; w: number; h: number };
let pins: Pin[] | undefined;
let box: HTMLElement | null = null;

function all(): Pin[] {
  if (!pins) {
    box = document.querySelector<HTMLElement>(".pins");
    pins = [...document.querySelectorAll<HTMLElement>("[data-pin]")].map((el) => ({ el, x: NaN, y: NaN, shown: false, w: 0, h: 0 }));
    // A pin's size changes when the site's font arrives, or the root font size with the window.
    const remeasure = () => {
      for (const p of pins!) {
        p.w = p.h = 0;
        p.x = p.y = NaN;
      }
    };
    document.fonts?.addEventListener("loadingdone", remeasure);
    addEventListener("resize", remeasure);
  }
  return pins;
}

function show(p: Pin, shown: boolean) {
  if (p.shown === shown) return;
  p.shown = shown;
  if (shown) p.el.dataset.shown = "";
  else delete p.el.dataset.shown;
}

/** Places each garage's pin over the top of its opening. A pin shows only in the pit lane, for a garage
    within 80 m, in front of the camera, on screen, wholly right of the panel's text, clear of the HUD and
    the map, and clear of any nearer garage's pin. */
export function updatePins(camera: Camera, view: View, chapter: number): void {
  const list = all();
  // Hidden where the map is a bar (phones) and under ?clean: the box has no layout there.
  const inLane = chapter === PIT && !!box && box.getClientRects().length > 0;
  const metres = list.map((_, i) => {
    const a = PIN_ANCHORS[i]?.at;
    return a ? Math.hypot(a[0] - camera.position.x, a[1] - camera.position.y, a[2] - camera.position.z) : Infinity;
  });
  // Nearer garages first: a farther one's pin that would overlap a nearer one's stays hidden.
  const placed: { left: number; top: number; right: number; bottom: number }[] = [];
  const order = list.map((_, i) => i).sort((a, b) => metres[a] - metres[b]);
  for (const i of order) {
    const p = list[i];
    const anchor = PIN_ANCHORS[i];
    if (!inLane || !anchor || metres[i] > FAR) {
      show(p, false);
      continue;
    }
    if (!p.w) {
      p.w = p.el.offsetWidth;
      p.h = p.el.offsetHeight;
    }
    const s = toScreen(anchor.at, camera, view.width, view.height);
    // The pin's box: centred over the anchor, standing on its stem.
    const left = s.x - p.w / 2;
    const top = s.y - STEM - p.h;
    const apart = !placed.some((b) => left < b.right + GAP && left + p.w > b.left - GAP && top < b.bottom && s.y > b.top);
    const ok = s.inside && apart && clear(left, top, p.w, s.y - top, view);
    if (ok) placed.push({ left, top, right: left + p.w, bottom: s.y });
    // Written when it moves more than half a pixel (or has never been placed).
    if (ok && !(Math.abs(s.x - p.x) <= 0.5 && Math.abs(s.y - p.y) <= 0.5)) {
      p.x = s.x;
      p.y = s.y;
      p.el.style.transform = `translate(${(s.x - p.w / 2).toFixed(1)}px, ${(s.y - STEM - p.h).toFixed(1)}px)`;
    }
    show(p, ok);
  }
}

/** Each pin's name, place and whether it shows (for the tests). */
export function pinState(): { name: string; x: number; y: number; shown: boolean }[] {
  return all().map((p, i) => ({ name: PIN_ANCHORS[i]?.name ?? "", x: p.x, y: p.y, shown: p.shown }));
}

/** A click on a pin opens its project's sheet, as the list's button for it does (focus returns there). */
export function bindPins(open: (button: HTMLElement) => void): void {
  for (const p of all())
    p.el.addEventListener("click", () => {
      const button = document.querySelector<HTMLElement>(`.garage[data-opens="${p.el.dataset.opens}"]`);
      if (button) open(button);
    });
}
