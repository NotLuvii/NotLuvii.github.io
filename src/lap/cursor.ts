import { pickAt } from "./pick";
import { createTrail, ribbon, smooth, TRAIL, widths } from "./trail";

/* A cursor for mice, trackpads and pens: a dot where the pointer is, a ring that comes after it and grows over what
   can be clicked, a line of light where it has been (or liquid, where the picture can have it: look/liquid.ts), and sparks at a click (trail.ts; .cursor in lap.css). The
   system's own pointer stands in for it while the lap loads, which can hold the page and with it anything the page
   draws; over text fields; and while a sheet is open. It draws only while something of it moves. */

/** How quickly the ring catches the pointer: a critically damped spring at this rate (per second) is within
    a pixel of a 200 px move in about 0.35 s, and never overshoots. */
const RATE = 22;

/** The line of light, from the outside in: how wide each layer is (times the line's width), how strong, and whether it is
    white (not in the white paddock, where that would leave the line hollow). */
const LAYERS: readonly (readonly [wide: number, alpha: number, white?: boolean])[] = [
  [1, 0.4],
  [0.78, 0.9],
  [0.46, 0.55, true],
  [0.3, 0.85, true],
];
/** The glow round it: one soft spot, stamped along the line. How wide it is (times the line's width), how strong each
    stamp, and how far apart they are (of their own width, or they would show one by one; at least 2 px). Shapes with edges take many layers to look soft, and each costs a frame's time. */
const GLOW = { wide: 4.2, alpha: 0.075, apart: 0.11 };

/** A soft round spot of a colour. */
function spot(doc: Document, color: string): HTMLCanvasElement {
  const c = doc.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  // A bell curve's fall-off, on the colour's own alpha.
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(0, 0, 0, ${((Math.exp(-4.5 * (i / 8) ** 2) - Math.exp(-4.5)) / (1 - Math.exp(-4.5))).toFixed(3)})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, 64, 64);
  return c;
}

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
  const canvas = doc.createElement("canvas");
  canvas.className = "cursor-trail";
  canvas.setAttribute("aria-hidden", "true");
  doc.body.append(canvas, ring, dot);
  const html = doc.documentElement;
  const trail = createTrail();
  const ctx = canvas.getContext("2d");
  // The line's colour (none: white on black, and dark on white) and the section's, for the sparks, are read as a move
  // begins, not at every frame.
  let hue = "#fff";
  let ink = "#fff";
  let glow: { ink: string; spot: HTMLCanvasElement } | undefined;
  let size = "";
  // What was drawn last, to clear no more than that.
  let drawn: [number, number, number, number] | undefined;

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

  /** The line and the sparks, as they are `now`. */
  const paint = (now: number) => {
    if (!ctx) return;
    // Its edges are soft, so on the sharpest screens it is drawn at less than their full size.
    const ratio = Math.min(1.5, win.devicePixelRatio || 1);
    const [w, h] = [win.innerWidth, win.innerHeight];
    if (size !== `${w} ${h} ${ratio}`) {
      size = `${w} ${h} ${ratio}`;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    } else if (drawn) ctx.clearRect(...drawn);
    drawn = undefined;
    // Where the picture has liquid behind the pointer (look/liquid.ts), that is its line.
    const line = html.hasAttribute("data-liquid") ? [] : smooth(trail.at(now));
    const sparks = trail.sparks(now);
    if (line.length < 3 && !sparks.length) return;
    ctx.strokeStyle = hue;
    const wide = widths(line);
    if (glow?.ink !== ink) glow = { ink, spot: spot(doc, ink) };
    ctx.globalAlpha = GLOW.alpha;
    let next = 0;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      for (; next <= long; ) {
        const u = long ? next / long : 0;
        const d = GLOW.wide * TRAIL.width * (wide[i - 1] + (wide[i] - wide[i - 1]) * u);
        if (d > 1) ctx.drawImage(glow.spot, a.x + (b.x - a.x) * u - d / 2, a.y + (b.y - a.y) * u - d / 2, d, d);
        next += Math.max(2, GLOW.apart * d);
      }
      next -= long;
    }
    const dark = html.dataset.at !== "paddock";
    for (const [size, alpha, white] of LAYERS) {
      const edge = ribbon(line, size * TRAIL.width, wide);
      if (edge.length < 6) break;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = white && dark ? "#fff" : ink;
      ctx.beginPath();
      edge.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
      ctx.fill();
    }
    ctx.lineCap = "round";
    for (const s of sparks) {
      ctx.globalAlpha = s.life;
      ctx.lineWidth = 0.6 + 1.6 * s.life;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.022, s.y - s.vy * 0.022);
      ctx.stroke();
    }
    const all = [...line, ...sparks];
    const [xs, ys] = [all.map((p) => p.x), all.map((p) => p.y)];
    const pad = 40;
    const [l, t] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
    drawn = [l, t, Math.max(...xs) + pad - l, Math.max(...ys) + pad - t];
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
      frame = trail.busy(now) ? win.requestAnimationFrame(step) : 0;
    } else frame = win.requestAnimationFrame(step);
    place();
    paint(now);
  };

  const wake = () => {
    if (frame) return;
    last = performance.now();
    ink = win.getComputedStyle(canvas).color;
    hue = win.getComputedStyle(ring).borderTopColor;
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
      // Between two frames a fast hand has been in more places than one.
      const moves = e.getCoalescedEvents?.() ?? [];
      for (const m of moves.length ? moves : [e]) trail.add(m.clientX, m.clientY, m.timeStamp);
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
      trail.burst(e.clientX, e.clientY, performance.now());
      wake();
    },
    { passive: true }
  );
  for (const type of ["pointerup", "pointercancel"]) win.addEventListener(type, () => delete ring.dataset.down, { passive: true });
  // Gone while the pointer is outside the window.
  html.addEventListener("pointerleave", () => {
    delete ring.dataset.shown;
    delete dot.dataset.shown;
    trail.clear();
  });
  return ring;
}
