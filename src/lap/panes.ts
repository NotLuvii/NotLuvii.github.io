import type { Leaf } from "./pages";
import { type Sheet, sheetTexture } from "./look/leaves";

/* The words' pages, handed over to the picture. Chrome (and Edge) can draw a part of the page into a canvas and leave it
   what it was: its links are pressed, its words are found, selected and read aloud, and the focus shows ("HTML in
   canvas", https://github.com/WICG/html-in-canvas). So each panel's page is put inside a canvas of its own, which stands
   and turns where the page did (pages.ts) but isn't seen, and what the browser draws there goes to the graphics card:
   the lap lays it into its picture (look/leaves.ts), where it curls, goes through the lens, and the liquid bends it.
   Everywhere else the page is simply the page, turned by CSS. */

/** What the browsers' own types don't have yet. */
type Drawable = HTMLCanvasElement & { onpaint: ((e: Event) => void) | null; requestPaint(): void };
type Draws = CanvasRenderingContext2D & { drawElementImage(el: Element, x: number, y: number, w: number, h: number): unknown };

export const canDrawPages = (win: Window & typeof globalThis = window): boolean =>
  "requestPaint" in win.HTMLCanvasElement.prototype && "onpaint" in win.HTMLCanvasElement.prototype && "drawElementImage" in win.CanvasRenderingContext2D.prototype && "moveBefore" in win.Element.prototype;

/** The shade is soft: this many pixels of it, across and down, are plenty. */
const SHADE = [192, 120] as const;

type Pane = { leaf: Leaf; canvas: Drawable; back: Drawable; shade: HTMLElement; sheet: Sheet; on: boolean; painted: boolean; shaded: boolean; wrapped: boolean };

/** `redraw` is told whenever the browser has drawn a page anew. */
export function createPanes(leaves: readonly Leaf[], redraw: () => void) {
  const make = (cls: string, inner: HTMLElement, width: number, height: number): Drawable => {
    const c = document.createElement("canvas") as Drawable;
    c.className = cls;
    c.setAttribute("content", "drawable");
    c.width = width;
    c.height = height;
    inner.setAttribute("drawable", "");
    return c;
  };
  const panes: Pane[] = leaves.map((leaf) => {
    const canvas = make("pane", leaf.page, 1, 1);
    const shade = document.createElement("div");
    const back = make("pane-shade", shade, ...SHADE);
    back.setAttribute("aria-hidden", "true");
    back.append(shade);
    const sheet: Sheet = { words: sheetTexture(canvas), shade: sheetTexture(back), pose: { yaw: 0, pitch: 0, z: 0, bend: 0, ox: 0.5, oy: 0.5 }, alpha: 0, shaded: 1, width: 1, height: 1 };
    const pane: Pane = { leaf, canvas, back, shade, sheet, on: false, painted: false, shaded: false, wrapped: false };
    const paint = (c: Drawable, el: HTMLElement, t: Sheet["words"], done: () => void) => () => {
      if (!pane.on) return;
      const x = c.getContext("2d") as Draws;
      x.reset();
      try {
        x.drawElementImage(el, 0, 0, c.width, c.height);
      } catch {
        // Not drawn yet: it is asked for again.
        return c.requestPaint();
      }
      t.needsUpdate = true;
      done();
      redraw();
    };
    canvas.onpaint = paint(canvas, leaf.page, sheet.words, () => (pane.painted = true));
    back.onpaint = paint(back, shade, sheet.shade, () => (pane.shaded = true));
    return pane;
  });
  type Mover = { moveBefore(n: Node, before: Node | null): void };

  /** Puts a page in its canvas, keeping the focus, the selection and what is moving on it; or takes it out again. */
  const wrap = (p: Pane) => {
    const { leaf, canvas, back } = p;
    leaf.el.insertBefore(back, leaf.page);
    leaf.el.insertBefore(canvas, leaf.page);
    (canvas as unknown as Mover).moveBefore(leaf.page, null);
    leaf.page.style.transform = "";
    leaf.mover = canvas;
    leaf.css = undefined;
    p.wrapped = true;
  };
  const unwrap = (p: Pane) => {
    const { leaf, canvas, back } = p;
    delete leaf.el.dataset.drawn;
    (leaf.el as unknown as Mover).moveBefore(leaf.page, canvas);
    canvas.remove();
    back.remove();
    leaf.mover = leaf.page;
    leaf.css = undefined;
    p.wrapped = p.on = p.painted = p.shaded = false;
  };
  // A canvas prints as a picture, or not at all: on paper the page is the page.
  let paper = false;
  addEventListener("beforeprint", () => {
    paper = true;
    for (const p of panes) if (p.wrapped) unwrap(p);
  });
  addEventListener("afterprint", () => (paper = false));

  const size = (p: Pane, on: boolean) => {
    const r = Math.min(2, devicePixelRatio || 1);
    const [w, h] = on ? [Math.round(p.leaf.el.clientWidth * r), Math.round(p.leaf.el.clientHeight * r)] : [1, 1];
    if (p.canvas.width === w && p.canvas.height === h) return;
    p.canvas.width = w;
    p.canvas.height = h;
    p.painted = false;
    // Its texture can't grow: a new one is made for the new size.
    p.sheet.words.dispose();
    if (on) {
      [p.sheet.width, p.sheet.height] = [p.leaf.el.clientWidth, p.leaf.el.clientHeight];
      // The shade is what the panel's own would be, at this size (lap.css, .panel::before).
      const s = getComputedStyle(p.leaf.el, "::before");
      p.shade.style.cssText = `width:100%;height:100%;background-image:${s.backgroundImage};scale:${s.scale}`;
      p.canvas.requestPaint();
      p.back.requestPaint();
    }
  };

  return {
    /** The pages to draw now. One goes into its canvas while it isn't seen: `hidden`, none is. */
    sheets(hidden: boolean): readonly Sheet[] {
      const out: Sheet[] = [];
      if (paper) return out;
      for (const p of panes) {
        if (!p.wrapped) {
          if (p.leaf.at > 0 && !hidden) continue;
          wrap(p);
        }
        // Still on its way out for a moment after its share of the scroll is over (glide.ts).
        const there = p.leaf.at > 0 || (p.on && Number(getComputedStyle(p.leaf.el).opacity) > 0.004);
        if (there !== p.on) {
          p.on = there;
          if (!there) {
            size(p, false);
            delete p.leaf.el.dataset.drawn;
          }
        }
        if (!there) continue;
        size(p, true);
        if (!p.painted || !p.shaded || !p.leaf.pose) continue;
        p.sheet.pose = p.leaf.pose;
        p.sheet.alpha = Number(getComputedStyle(p.leaf.el).opacity);
        p.sheet.shaded = p.leaf.el.hasAttribute("data-middle") ? 0 : 1;
        out.push(p.sheet);
        // From here on the picture shows it, and its own canvas isn't seen (lap.css).
        p.leaf.el.dataset.drawn = "";
      }
      return out;
    },
    /** The picture can't show them for now: they show themselves. */
    drop() {
      for (const p of panes) if (p.wrapped) unwrap(p);
    },
  };
}
