/* The words over the lap. Every panel is real text in the page, all the time; while the lap runs each one
   stands still over the scene, and shows only while its own shot does, so that one short thing is read at a
   time and nothing is read while the car drives from one section to the next. */

/** In screens of scroll: how long a panel takes to come or go, and how far it keeps from a chapter line. */
export const FADE = 0.16;
export const CLEAR = 0.5;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** How strongly a panel shows `s` screens into its share of `length` screens. The lap's first panel is there
    from the start, and its last stays. */
export function shown(s: number, length: number, o: { first?: boolean; last?: boolean; opens?: boolean; ends?: boolean }): number {
  const from = o.opens ? CLEAR : 0;
  const to = length - (o.ends ? CLEAR : 0);
  const come = o.first ? 1 : clamp01((s - from) / FADE);
  const go = o.last ? 1 : clamp01((to - s) / FADE);
  return Math.min(come, go);
}

/** How far down a panel taller than the screen has been read (0–1), `s` screens into its share: it rolls
    between its coming and its going. */
export function rolled(s: number, length: number, o: Parameters<typeof shown>[2]): number {
  const from = (o.first ? 0 : (o.opens ? CLEAR : 0) + FADE) + 0.05;
  const to = length - (o.last ? 0 : (o.ends ? CLEAR : 0) + FADE) - 0.05;
  return clamp01((s - from) / Math.max(0.01, to - from));
}

type Panel = { el: HTMLElement; words: HTMLElement; top: number; length: number; over: number; at: number; roll: number; edge: Parameters<typeof shown>[2] };

/** `arrive` is told when the focus has moved the page to a control, and whether that is on another panel: the
    lap goes straight there, so that what has the focus is never still on its way. */
export function createPanels(track: HTMLElement, arrive: (elsewhere: boolean) => void) {
  const html = document.documentElement;
  const panels: Panel[] = [...track.querySelectorAll<HTMLElement>(".stick")].map((stick, i, all) => {
    const stop = stick.parentElement!;
    const mine = [...stop.querySelectorAll(".stick")];
    const [first, last] = [i === 0, i === all.length - 1];
    const el = stick.querySelector<HTMLElement>(".panel")!;
    return { el, words: el.querySelector<HTMLElement>(".words")!, top: 0, length: 1, over: 0, at: NaN, roll: NaN, edge: { first, last, opens: mine[0] === stick, ends: mine[mine.length - 1] === stick } };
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
      p.el.toggleAttribute("data-tall", p.over > 0);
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
    const from = (p.edge.first ? 0 : (p.edge.opens ? CLEAR : 0) + FADE) + 0.05;
    const to = p.length - (p.edge.last ? 0 : (p.edge.ends ? CLEAR : 0) + FADE) - 0.05;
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
    /** Brings every panel up to date with a scroll position (the damped one the camera follows). */
    update(scroll: number) {
      for (const p of panels) {
        const s = (scroll - p.top) / vh;
        const at = shown(s, p.length, p.edge);
        if (at !== p.at) {
          p.at = at;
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
    },
  };
}
