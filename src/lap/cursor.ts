import { pickAt } from "./pick";

/* A cursor for mice, trackpads and pens: a dot where the pointer is, and a ring that comes after it and grows over what
   can be clicked (.cursor in lap.css). What it leaves behind it is in the picture: look/liquid.ts. The
   system's own pointer stands in for it while the lap loads, which can hold the page and with it anything the page
   draws; over text fields; and while a sheet is open. It draws only while something of it moves. */

/** How quickly the ring catches the pointer: a critically damped spring at this rate (per second) is within
    a pixel of a 200 px move in about 0.35 s, and never overshoots. */
const RATE = 22;

/** What a ring over this element should be: a link or button, or a project on show, grows it, a text field hides it. */
export function stateOver(el: Element | null): "" | "link" | "text" {
  if (!el) return "";
  if (el.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return "text";
  if (el.closest("a[href], button, label, summary, [role=button]") || pickAt(el)) return "link";
  return "";
}

/** Mounts it, and gives its ring. null on coarse pointers, forced colours or reduced motion. */
export function mountCursor(doc: Document = document): HTMLElement | null {
  const win = doc.defaultView;
  if (!win) return null;
  const mq = (q: string) => win.matchMedia(q).matches;
  if (!mq("(pointer: fine)") || mq("(forced-colors: active)") || mq("(prefers-reduced-motion: reduce)")) return null;

  const ring = doc.createElement("div");
  ring.className = "cursor";
  ring.setAttribute("aria-hidden", "true");
  const dot = doc.createElement("div");
  dot.className = "cursor-dot";
  dot.setAttribute("aria-hidden", "true");
  doc.body.append(ring, dot);
  const html = doc.documentElement;

  // Where the ring is, how fast it moves, and where the pointer is, in CSS pixels.
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;
  let tx = 0;
  let ty = 0;
  let seen = false;
  let frame = 0;
  let last = 0;
  let state = "";

  // Its place is `translate`, which its size (`scale`, in lap.css) leaves alone: in `transform` it would be scaled too.
  const place = () => (ring.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`);

  /** One axis of the spring over dt seconds, solved exactly, so a long frame can't overshoot. */
  const spring = (p: number, v: number, to: number, dt: number): [number, number] => {
    const c1 = p - to;
    const c2 = v + RATE * c1;
    const e = Math.exp(-RATE * dt);
    return [to + (c1 + c2 * dt) * e, (c2 - RATE * (c1 + c2 * dt)) * e];
  };

  const step = (now: number) => {
    // Not capped: the spring is solved exactly and critically damped, so a long frame (a slow device, or
    // loading holding the page) brings the ring to the pointer instead of leaving it seconds behind.
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    [x, vx] = spring(x, vx, tx, dt);
    [y, vy] = spring(y, vy, ty, dt);
    if (Math.abs(tx - x) < 0.1 && Math.abs(ty - y) < 0.1 && Math.abs(vx) + Math.abs(vy) < 1) {
      x = tx;
      y = ty;
      vx = vy = 0;
      frame = 0;
    } else frame = win.requestAnimationFrame(step);
    place();
  };

  const wake = () => {
    if (frame) return;
    last = performance.now();
    frame = win.requestAnimationFrame(step);
  };

  win.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "touch") return;
      tx = e.clientX;
      ty = e.clientY;
      if (!seen) {
        // The first move puts the ring there: it doesn't fly in from a corner.
        seen = true;
        x = tx;
        y = ty;
        place();
      }
      dot.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      ring.dataset.shown = dot.dataset.shown = "";
      if (html.dataset.scene === "ready") html.dataset.cursor = "";
      const next = stateOver(e.target as Element | null);
      if (next !== state) {
        state = next;
        for (const el of [ring, dot])
          if (state) el.dataset.state = state;
          else delete el.dataset.state;
      }
      wake();
    },
    { passive: true }
  );
  win.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "touch" || state === "text") return;
      ring.dataset.down = "";
    },
    { passive: true }
  );
  for (const type of ["pointerup", "pointercancel"]) win.addEventListener(type, () => delete ring.dataset.down, { passive: true });
  // Gone while the pointer is outside the window.
  html.addEventListener("pointerleave", () => {
    delete ring.dataset.shown;
    delete dot.dataset.shown;
  });
  return ring;
}
