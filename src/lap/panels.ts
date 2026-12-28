/* The words over the lap. Every panel is real text in the page, all the time; while the lap runs each one
   stands still over the scene, and shows only while its own shot does, so that one short thing is read at a
   time and nothing is read while the car drives from one section to the next. */

import { handOver } from "./glide";
import type { Leaf, Side } from "./pages";
import { LINES } from "./path";

/** In screens of scroll: how long a panel takes to come or go, and how far it keeps from a chapter line. */
export const FADE = 0.25;
export const CLEAR = 0.5;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** `comes`, `goes`: with one of the camera's swings (swings.ts), all at once, in its own time (glide.ts). */
type Edge = { first?: boolean; last?: boolean; opens?: boolean; ends?: boolean; comes?: boolean; goes?: boolean };
/** Where in its share a panel begins to come, and has gone. */
const between = (length: number, o: Edge): [number, number] => [o.opens ? CLEAR : 0, length - (o.ends ? CLEAR : 0)];

/** How strongly a panel shows `s` screens into its share of `length` screens. The lap's first panel is there
    from the start, and its last stays. */
export function shown(s: number, length: number, o: Edge): number {
  const [from, to] = between(length, o);
  const come = o.first ? 1 : o.comes ? Number(s >= 0) : clamp01((s - from) / FADE);
  const go = o.last ? 1 : o.goes ? Number(s < length) : clamp01((to - s) / FADE);
  return Math.min(come, go);
}

/** Where in its share it stands in full, and a little inside that. */
function standing(length: number, o: Edge): [number, number] {
  const [from, to] = between(length, o);
  return [(o.first || o.comes ? 0 : from + FADE) + 0.05, (o.last || o.goes ? length : to - FADE) - 0.05];
}

/** How far down a panel taller than the screen has been read (0–1), `s` screens into its share: it rolls
    between its coming and its going. */
export function rolled(s: number, length: number, o: Edge): number {
  const [from, to] = standing(length, o);
  return clamp01((s - from) / Math.max(0.01, to - from));
}

type Panel = { el: HTMLElement; words: HTMLElement; top: number; length: number; over: number; at: number; roll: number; edge: Edge; leaf: Leaf };

/** `arrive` is told when the focus has moved the page to a control, and whether that is on another panel: the
    lap goes straight there, so that what has the focus is never still on its way. */
export function createPanels(track: HTMLElement, arrive: (elsewhere: boolean) => void) {
  const html = document.documentElement;
  const panels: Panel[] = [...track.querySelectorAll<HTMLElement>(".stick")].map((stick, i, all) => {
    const stop = stick.parentElement!;
    const mine = [...stop.querySelectorAll(".stick")];
    const [first, last] = [i === 0, i === all.length - 1];
    const swings = LINES.some((l) => l.stop === Number(stop.dataset.stop));
    const el = stick.querySelector<HTMLElement>(".panel")!;
    const page = el.querySelector<HTMLElement>(".page")!;
    const leaf: Leaf = { el, page, mover: page, side: el.dataset.side as Side, at: 0, way: 1, tall: false };
    return { leaf, el, words: el.querySelector<HTMLElement>(".words")!, top: 0, length: 1, over: 0, at: NaN, roll: NaN, edge: { first, last, opens: mine[0] === stick, ends: mine[mine.length - 1] === stick, comes: swings && mine[0] !== stick, goes: swings && mine[mine.length - 1] !== stick } };
  });
  let vh = 1;
  html.dataset.live = "";
  const measure = () => {
    vh = html.clientHeight || innerHeight;
    for (const p of panels) {
      const r = p.el.parentElement!.getBoundingClientRect();
      p.top = r.top + scrollY;
      // The last one's share ends where the page does.
      p.length = (p.edge.last ? Math.max(0.5 * vh, r.height - vh) : r.height) / vh;
      const style = getComputedStyle(p.el);
      p.over = Math.max(0, p.words.offsetHeight - (p.el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)));
      p.el.toggleAttribute("data-tall", (p.leaf.tall = p.over > 0));
      p.roll = NaN;
    }
  };
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(track);
  for (const p of panels) ro.observe(p.words);
  addEventListener("resize", measure);

  /** The scroll position where a panel stands in full, rolled to show `target` if it is taller than the screen. */
  const settled = (p: Panel, target?: HTMLElement) => {
    let share = 0.5;
    if (p.over && target) {
      const y = target.getBoundingClientRect().top - p.words.getBoundingClientRect().top + target.offsetHeight / 2;
      const room = p.words.offsetHeight - p.over;
      share = clamp01((y - room / 2) / p.over);
    }
    const [from, to] = standing(p.length, p.edge);
    return p.top + (from + share * (to - from)) * vh;
  };

  // A control given the focus from the keyboard brings its panel, and the lap, to it.
  document.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement;
    // Focus going back to what opened a sheet (dialog.ts) stays where the reader left the page.
    if (html.dataset.returning !== undefined || el.closest("dialog")) return;
    // Nor does one just pressed with the mouse or a finger move: it must still be there when it is let go.
    if (!el.matches(":focus-visible")) return;
    const p = panels.find((p) => p.el.contains(el));
    if (!p) return;
    const r = el.getBoundingClientRect();
    // Clear of the header and the strip, which its padding stands for.
    const style = getComputedStyle(p.el);
    if (p.at > 0.9 && r.top >= parseFloat(style.paddingTop) - 1 && r.bottom <= vh - parseFloat(style.paddingBottom) + 1) return;
    scrollTo({ top: settled(p, el), behavior: "instant" });
    arrive(p.at <= 0.9);
  });

  // So do words selected in a panel that isn't on show: the browser's search leaves its match selected when it closes.
  document.addEventListener("selectionchange", () => {
    const s = getSelection();
    if (!s || s.isCollapsed || !s.anchorNode || !s.focusNode) return;
    const p = panels.find((p) => p.el.contains(s.anchorNode) && p.el.contains(s.focusNode));
    const el = s.anchorNode instanceof HTMLElement ? s.anchorNode : s.anchorNode.parentElement;
    if (!p || !el || p.at > 0.5) return;
    scrollTo({ top: settled(p, el), behavior: "instant" });
    arrive(true);
  });

  return {
    leaves: panels.map((p) => p.leaf),
    /** Brings every panel up to date with a scroll position (the damped one the camera follows). `flows`: the lap
        came there, and wasn't put there. */
    update(scroll: number, flows = false) {
      let [left, came]: (Panel | undefined)[] = [];
      for (const p of panels) {
        const s = (scroll - p.top) / vh;
        const at = shown(s, p.length, p.edge);
        if (at !== p.at) {
          if (p.edge.comes || p.edge.goes) {
            if (p.at === 1 && at === 0) left = p;
            if (p.at === 0 && at === 1) came = p;
          }
          // Which way the words are on: in, or out the other side (pages.ts).
          p.leaf.way = s < p.length / 2 ? 1 : -1;
          p.at = p.leaf.at = at;
          p.el.style.setProperty("--at", at.toFixed(3));
          p.el.toggleAttribute("data-on", at > 0.5);
          p.el.toggleAttribute("data-off", at === 0);
        }
        if (at > 0 && p.over) {
          const roll = Math.round(rolled(s, p.length, p.edge) * p.over);
          if (roll !== p.roll) p.words.style.transform = `translateY(${-(p.roll = roll)}px)`;
        } else if (!p.over && p.roll !== 0) {
          p.roll = 0;
          p.words.style.transform = "";
        }
      }
      if (flows && left && came) handOver(left.el, came.el);
    },
  };
}
