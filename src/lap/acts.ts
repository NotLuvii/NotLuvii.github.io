import { lap } from "../content";
import { screensAt, SPANS, type StopId } from "./chapters";
import { SLIDE, travel } from "./glide";

/* The lap's two halves, the projects and the experience. The name of each fills the screen as the car falls into
   it, when nothing else is there to be read, and then goes up beside the wordmark and stays for as long as its half
   does. Only a picture of a heading: the real ones are in the page, over the first project and the first job. */

export type ActState = "" | "big" | "small";
const ids = lap.stops.map((s) => s.id) as StopId[];
/** In screens past the line of the stop it is named over: when it comes, and when it goes up. */
const COMES: Partial<Record<StopId, number>> = { "f1-simulator": -0.2, paddock: 0.02 };
const RISES = 0.4;
/** How long before the next half's line it goes. */
const GOES = 0.4;

/** How each act's name stands at lap progress t. */
export function actsAt(t: number): ActState[] {
  return lap.acts.map((a) => {
    const i = ids.indexOf(a.at);
    const x = screensAt(t, i);
    const last = i + a.stops - 1;
    const left = SPANS[ids[last]] - screensAt(t, last);
    return x < COMES[a.at]! || left < GOES ? "" : x < RISES ? "big" : "small";
  });
}

/** Shows them. The returned function takes the lap's progress, and whether the lap came there or was put there. */
export function createActs(root: Document): (t: number, flows: boolean) => void {
  const els = [...root.querySelectorAll<HTMLElement>("[data-act]")];
  const wordmark = root.querySelector<HTMLElement>(".wordmark")!;
  let was: ActState[] = els.map(() => "");
  const moving = els.map((): Animation | undefined => undefined);
  return (t, flows) => {
    const now = actsAt(t);
    els.forEach((el, i) => {
      if (now[i] === was[i]) return;
      const from = el.getBoundingClientRect();
      const { opacity: shown, fontSize, color } = getComputedStyle(el);
      moving[i]?.cancel();
      el.style.setProperty("--after", `${Math.round(wordmark.getBoundingClientRect().right)}px`);
      el.dataset.state = now[i];
      if (!flows) return;
      const [a, b] = [was[i], now[i]];
      const origin = { transformOrigin: "0 0" };
      if (a && b) {
        const is = getComputedStyle(el);
        moving[i] = el.animate([{ ...origin, transform: travel(from, el.getBoundingClientRect(), parseFloat(fontSize) / parseFloat(is.fontSize)), opacity: shown, color }, { ...origin, transform: "none", opacity: is.opacity, color: is.color }], { duration: 760, easing: SLIDE });
      } else if (b) moving[i] = el.animate([{ transform: `translateX(${b === "big" ? "42vw" : "2rem"})`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 700, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
      else {
        // Out where it stood; its place is empty from now on.
        el.dataset.state = a;
        const out = (moving[i] = el.animate([{ transform: "none", opacity: 1 }, { transform: `translateX(${a === "big" ? "42vw" : "-2rem"})`, opacity: 0 }], { duration: 320, easing: "ease-in", fill: "forwards" }));
        out.onfinish = () => {
          el.dataset.state = "";
          out.cancel();
        };
      }
    });
    was = now;
  };
}
