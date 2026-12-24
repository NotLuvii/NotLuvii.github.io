/* The last of the lap: once the picture has gone to black there are only the words, so they go from their side of
   the screen to the middle of it, and back when the picture comes back. The page is simply laid out the other
   way (lap.css, [data-middle]), and each piece travels from where it stood to where it now stands. */

/** How black the picture is when they set off, 0–1. */
const FROM = 0.85;
const MOVE: KeyframeAnimationOptions = { duration: 1300, easing: "cubic-bezier(0.65, 0, 0.2, 1)" };

/** Each word of a sentence in a box of its own: its lines break in other places in the middle, so its words travel
    one by one. The spaces stay between them, and it reads as it did. */
function words(el: HTMLElement): HTMLElement[] {
  if (!el.firstElementChild)
    el.replaceChildren(
      ...el.textContent!.trim().split(/\s+/).flatMap((w, i) => {
        const span = document.createElement("span");
        span.className = "word";
        span.textContent = w;
        return i ? [" ", span] : [span];
      }),
    );
  return [...el.children] as HTMLElement[];
}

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
    const pieces = [...block.children].flatMap((c) => (c.matches(".contact-line") ? words(c as HTMLElement) : c.matches(".credit") ? [] : [c as HTMLElement]));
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
