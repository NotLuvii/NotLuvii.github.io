/* A cursor for mice, trackpads and pens: a ring that trails the pointer as an accent, grows over what can
   be clicked, and goes over text fields and while a sheet is open (see .cursor in lap.css). The system's
   own pointer stays: an enlarged one is kept, and one shows while loading holds the page. It draws only
   while it moves. */

/** How quickly the ring catches the pointer: a critically damped spring at this rate (per second) is within
    a pixel of a 200 px move in about 0.2 s, and never overshoots. */
const RATE = 35;

/** What a ring over this element should be: a link or button grows it, a text field hides it. */
function stateOver(el: Element | null): "" | "link" | "text" {
  if (!el) return "";
  if (el.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return "text";
  if (el.closest("a[href], button, label, summary, [role=button]")) return "link";
  return "";
}

/** A 28 px ring that trails a fine pointer (critically damped) over the system's own, grows to 1.6× over
    links and buttons, and goes over text fields and while a sheet is open. null on coarse pointers,
    forced colours or reduced motion. */
export function mountCursor(doc: Document = document): HTMLElement | null {
  const win = doc.defaultView;
  if (!win) return null;
  const mq = (q: string) => win.matchMedia(q).matches;
  if (!mq("(pointer: fine)") || mq("(forced-colors: active)") || mq("(prefers-reduced-motion: reduce)")) return null;

  const ring = doc.createElement("div");
  ring.className = "cursor";
  ring.setAttribute("aria-hidden", "true");
  doc.body.append(ring);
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

  const place = () => (ring.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`);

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
      ring.dataset.shown = "";
      const next = stateOver(e.target as Element | null);
      if (next !== state) {
        state = next;
        if (state) ring.dataset.state = state;
        else delete ring.dataset.state;
      }
      if (!frame) {
        last = performance.now();
        frame = win.requestAnimationFrame(step);
      }
    },
    { passive: true }
  );
  // Gone while the pointer is outside the window.
  html.addEventListener("pointerleave", () => delete ring.dataset.shown);
  return ring;
}
