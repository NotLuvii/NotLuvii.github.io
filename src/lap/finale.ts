/* The last of the lap: once the picture has gone to black there are only the words, so they go from their side of
   the screen to the middle of it, and back when the picture comes back. The page is simply laid out the other
   way (lap.css, [data-middle]), and each piece travels from where it stood to where it now stands. */

import { SLIDE, words } from "./glide";

/** How black the picture is when they set off, 0–1. */
const FROM = 0.85;
const MOVE: KeyframeAnimationOptions = { duration: 1300, easing: SLIDE };

/** `panel`: the last one. The returned function takes how black the picture is. */
export function createFinale(panel: HTMLElement): (black: number) => void {
  const block = panel.querySelector<HTMLElement>(".words")!;
  let middle = false;
  let moving: Animation[] = [];
  return (black) => {
    // One taller than the screen rolls past the header's controls: it keeps to its side.
    const want = black >= FROM && !panel.hasAttribute("data-tall");
    if (want === middle) return;
    middle = want;
    const pieces = [...block.children].flatMap((c) => (c.matches(".contact-line") ? /* its lines break in other places in the middle */ words(c as HTMLElement) : c.matches(".credit") ? [] : [c as HTMLElement]));
    const place = () => pieces.map((p) => p.getBoundingClientRect());
    // From where they are, on their way or not.
    const from = place();
    for (const a of moving) a.cancel();
    panel.toggleAttribute("data-middle", middle);
    const to = place();
    moving = pieces.map((p, i) => p.animate([{ translate: `${from[i].left - to[i].left}px ${from[i].top - to[i].top}px` }, { translate: "0 0" }], MOVE));
    const credit = block.querySelector(".credit");
    if (credit) moving.push(credit.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], MOVE));
  };
}
