import { stateOver } from "./cursor";

/* Where the pointer is, for everything in the picture that answers it. */

export type Pointer = {
  /** A mouse's or a pen's, -1 to 1 across and down: 0 when it has left the page. */
  readonly x: number;
  readonly y: number;
  /** The same as shares of the window, from its foot; null when there is none. */
  readonly at: [number, number] | null;
  /** A finger's, while it is down. */
  readonly finger: [number, number] | null;
};

/** `press`: on a press with a mouse that isn't on a text field. */
export function followPointer(press: () => void): Pointer {
  const p = { x: 0, y: 0, at: null as [number, number] | null, finger: null as [number, number] | null };
  if (matchMedia("(pointer: fine)").matches) {
    addEventListener("pointermove", (e) => {
      p.x = (e.clientX / innerWidth) * 2 - 1;
      p.y = (e.clientY / innerHeight) * 2 - 1;
      p.at = e.pointerType === "touch" ? null : [e.clientX / innerWidth, 1 - e.clientY / innerHeight];
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => {
      p.x = p.y = 0;
      p.at = null;
    });
    addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch" && stateOver(e.target as Element | null) !== "text") press();
    }, { passive: true });
  }
  const follow = (e: TouchEvent) => {
    const t = e.touches[0];
    p.finger = t ? [t.clientX / innerWidth, 1 - t.clientY / innerHeight] : null;
  };
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) addEventListener(type, follow, { passive: true });
  return p;
}
