/* Words that travel instead of being swapped. A piece of text that stands somewhere else a moment later goes there,
   word by word, as its lines may break in other places; the browser lays both out, and only the way between is
   drawn here. */

import { LENS_PX } from "./pages";

/** Out of the old place slowly, and into the new one softly. */
export const SLIDE = "cubic-bezier(0.65, 0, 0.2, 1)";
/** How long what leaves takes (ms). */
const OUT = 260;
const SETTLE = "cubic-bezier(0.16, 1, 0.3, 1)";

/** Each word of a sentence in a box of its own. The spaces stay between them, and it reads as it did. */
export function words(el: HTMLElement): HTMLElement[] {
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

type Box = Pick<DOMRect, "left" | "top" | "height">;
/** From where a line of text was to where it is, as a transform about its top left corner. `scale`: how much larger
    its type was. The two may be set with different leading, so it's their middles that meet. */
export function travel(was: Box, is: Box, scale: number): string {
  return `translate(${(was.left - is.left).toFixed(1)}px, ${(was.top + was.height / 2 - is.top - (is.height * scale) / 2).toFixed(1)}px) scale(${scale.toFixed(4)})`;
}
const size = (el: Element) => parseFloat(getComputedStyle(el).fontSize);

const running = new WeakMap<HTMLElement, Animation[]>();
const play = (panel: HTMLElement, el: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => running.get(panel)!.push(el.animate(frames, { fill: "backwards", ...options }));

/** One of a tool's panels gives way to the next, as the camera swings round the car: the tool's name travels from
    one to the other, the rest of the old one goes out past the lens, and the new one's comes from far off, each turning. */
export function handOver(from: HTMLElement, to: HTMLElement): void {
  const html = document.documentElement;
  const [a, b] = [from, to].map((p) => p.querySelector<HTMLElement>("[data-name]"));
  const [was, name] = [a ? words(a) : [], b ? words(b) : []];
  // It is measured, and leaves, from where it was read: by now it is on its way out (panels.ts).
  const at = from.style.getPropertyValue("--at");
  from.style.setProperty("--at", "1");
  // Both lie flat for it: the way from one to the other is drawn on the page.
  html.dataset.flat = "";
  const places = was.map((w) => w.getBoundingClientRect());
  from.style.setProperty("--at", at);
  for (const p of [from, to]) {
    for (const r of running.get(p) ?? []) r.cancel();
    running.set(p, []);
  }
  const goals = name.map((w) => w.getBoundingClientRect());
  delete html.dataset.flat;
  const side = to.dataset.side === "right" ? 1 : -1;
  const larger = a && b ? size(a) / size(b) : 1;
  if (was.length === name.length)
    name.forEach((w, i) => play(to, w, [{ transformOrigin: "0 0", transform: travel(places[i], goals[i], larger) }, { transformOrigin: "0 0", transform: "none" }], { duration: 460, easing: SLIDE, delay: 14 * i }));
  const rest = [...to.querySelectorAll<HTMLElement>(".words > *")].filter((e) => e !== b);
  rest.forEach((e, i) => play(to, e, [{ transform: `perspective(${LENS_PX}px) translate3d(${side * (5 + i)}rem, 0, ${-520 - 140 * i}px) rotateY(${-34 * side}deg)`, opacity: 0 }, { opacity: 1, offset: 0.55 }, { transform: `perspective(${LENS_PX}px)`, opacity: 1 }], { duration: 620, easing: SETTLE, delay: 270 + 45 * i }));
  // The line to the part, once the part has stopped.
  const line = to.querySelector<SVGElement>(".leaders");
  if (line) play(to, line, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 520 });
  // What leaves goes by the lens; its name has gone over to the other one.
  play(from, from, [{ opacity: 1 }, { opacity: 0 }], { duration: OUT, easing: "ease-out" });
  for (const e of from.querySelectorAll<HTMLElement>(".words > *")) play(from, e, [{ transform: `perspective(${LENS_PX}px)` }, { transform: `perspective(${LENS_PX}px) translate3d(${-6 * side}rem, 0, 460px) rotateY(${22 * side}deg)` }], { duration: OUT, easing: "ease-in" });
  if (a && name.length) play(from, a, [{ opacity: 0 }, { opacity: 0 }], { duration: OUT });
}
