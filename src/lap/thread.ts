import type { Camera } from "three";
import { thread } from "../content";
import { chapterStart, globalT } from "./chapters";
import { circuit } from "./circuit";
import { KEYFRAMES } from "./path";
import { clear, toScreen, type View } from "./pins";
import { READING } from "./screens";

/* The thread, in 3D: the basic page's evidence passing from one tool to the next, riding the racing line
   ahead of the camera. Once the scam detector's screen has been read, the phrases it caught ride the line
   to Sector 2, where they become the skills the resume matched. Those ride to the timing tower, which lists
   them while it's read, then on to Sector 3, where they become empty boxes, the vehicle counter's mark,
   until the bridge's screen is read. Each word is a label hidden from screen readers: the same idea is in
   the text, in the panels' thread lines. */

export type Carried = { u: number; text: string; box: boolean };

/** Metres ahead of the camera, along the racing line, of each carried word: 25, 45, 65, 85, … */
const ahead = (i: number) => 25 + 20 * i;
/** Height of a word above the racing line, in metres. */
const UP = 1.2;

/** The camera's lap position at t: its keyframes' lap positions, eased linearly between them. */
export function cameraU(t: number): number {
  const k = KEYFRAMES;
  if (t <= k[0].at) return k[0].u ?? 0;
  for (let i = 1; i < k.length; i++)
    if (t <= k[i].at) {
      const a = k[i - 1];
      const b = k[i];
      const f = b.at > a.at ? (t - a.at) / (b.at - a.at) : 1;
      return (a.u ?? 0) + ((b.u ?? 0) - (a.u ?? 0)) * f;
    }
  return k[k.length - 1].u ?? 0;
}

const SCAM = 1;
const RESUME = 2;
const TRAFFIC = 3;
/** Where each leg of the thread starts and ends, as lap progress. */
const PHRASES: [number, number] = [globalT(SCAM, READING["scam-detection"][1]), chapterStart(RESUME)];
const SKILLS_IN: [number, number] = [chapterStart(RESUME), globalT(RESUME, READING["resume-analyzer"][0])];
const SKILLS_ON: [number, number] = [globalT(RESUME, READING["resume-analyzer"][1]), chapterStart(TRAFFIC)];
const BOXES: [number, number] = [chapterStart(TRAFFIC), globalT(TRAFFIC, READING["vehicle-counter"][0])];
const within = (t: number, [from, to]: [number, number]) => t >= from && t < to;

/** What the thread carries at lap progress t, riding the racing line ahead of the camera: from the end
    of Sector 1's reading window, the phrases the scam tool caught; across the line into Sector 2 they
    become the skills the resume matched, which ride to the tower and, from the end of its window, on;
    across the line into Sector 3 they become empty boxes, the counter's own mark, until the bridge's
    screen is in the reading shot. Nothing elsewhere. */
export function threadAt(t: number): Carried[] {
  const words: { text: string; box: boolean }[] = within(t, PHRASES)
    ? thread.phrases.map((text) => ({ text, box: false }))
    : within(t, SKILLS_IN) || within(t, SKILLS_ON)
      ? thread.skills.map((text) => ({ text, box: false }))
      : within(t, BOXES)
        ? thread.skills.map(() => ({ text: "", box: true }))
        : [];
  if (!words.length) return [];
  const u = cameraU(t);
  return words.map((w, i) => ({ u: u + ahead(i) / circuit.length, ...w }));
}

/** Words nearer than this keep their full size; farther ones shrink with distance, to 85% (an
    0.8125rem word stays above 11 px). */
const NEAR = 25;
export const wordScale = (metres: number) => Math.min(1, Math.max(0.85, NEAR / metres));
/** Room between two words, in CSS pixels. */
const APART = 4;

type Label = { el: HTMLElement; text: string; box: boolean; x: number; y: number; s: number; shown: boolean; w: number; h: number };
let labels: Label[] | undefined;
let holder: HTMLElement | null = null;

function all(): Label[] {
  if (!labels) {
    holder = document.querySelector<HTMLElement>(".carry");
    labels = [...document.querySelectorAll<HTMLElement>("[data-carried]")].map((el) => ({ el, text: "", box: false, x: NaN, y: NaN, s: 1, shown: false, w: 0, h: 0 }));
    // A word's size changes when the site's font arrives, or the root font size with the window.
    const remeasure = () => {
      for (const l of labels!) {
        l.w = l.h = 0;
        l.x = l.y = NaN;
      }
    };
    document.fonts?.addEventListener("loadingdone", remeasure);
    addEventListener("resize", remeasure);
  }
  return labels;
}

function show(l: Label, shown: boolean) {
  if (l.shown === shown) return;
  l.shown = shown;
  if (shown) l.el.dataset.shown = "";
  else delete l.el.dataset.shown;
}

/** Places each carried word on the racing line ahead of the camera. A word shows only in front of the
    camera, on screen, wholly right of the panel's text and clear of the HUD and the map; none on phones. */
export function updateThread(camera: Camera, view: View, t: number): void {
  const list = all();
  // Hidden on phones and under ?clean: the box has no layout there.
  const carried = holder && holder.getClientRects().length > 0 ? threadAt(t) : [];
  // Looking down the line, perspective draws the words close together: nearer ones are placed first, and a
  // farther one that would overlap one rides above it.
  const placed: { left: number; top: number; right: number; bottom: number }[] = [];
  list.forEach((l, i) => {
    const c = carried[i];
    if (!c) return show(l, false);
    if (l.text !== c.text || l.box !== c.box) {
      l.el.textContent = c.text;
      l.el.toggleAttribute("data-box", c.box);
      l.text = c.text;
      l.box = c.box;
      l.w = l.h = 0;
      l.x = NaN;
    }
    if (!l.w) {
      l.w = l.el.offsetWidth;
      l.h = l.el.offsetHeight;
    }
    const at = circuit.at(c.u, circuit.line(c.u), UP);
    const p = toScreen(at, camera, view.width, view.height);
    const d = Math.hypot(at[0] - camera.position.x, at[1] - camera.position.y, at[2] - camera.position.z);
    const s = wordScale(d);
    // The word's box: centred over its point on the line, standing on it, or on a nearer word.
    const w = l.w * s;
    const h = l.h * s;
    const left = p.x - w / 2;
    let top = p.y - h;
    for (let moved = true; moved; ) {
      moved = false;
      for (const b of placed)
        if (left < b.right + APART && left + w > b.left - APART && top < b.bottom + APART && top + h > b.top - APART) {
          top = b.top - APART - h;
          moved = true;
        }
    }
    const ok = p.inside && clear(left, top, w, h, view);
    if (ok) placed.push({ left, top, right: left + w, bottom: top + h });
    // Written when it moves more than half a pixel, or changes size (or has never been placed).
    if (ok && !(Math.abs(left - l.x) <= 0.5 && Math.abs(top - l.y) <= 0.5 && Math.abs(s - l.s) < 0.01)) {
      l.x = left;
      l.y = top;
      l.s = s;
      l.el.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${s.toFixed(3)})`;
    }
    show(l, ok);
  });
}

/** Each carried word's text, whether it's a box, and whether it shows (for the tests). */
export function carriedState(): { text: string; box: boolean; shown: boolean }[] {
  return all().map((l) => ({ text: l.text, box: l.box, shown: l.shown }));
}
