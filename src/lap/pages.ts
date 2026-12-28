/* The words' pages in the room. Each panel's page stands turned towards the car, as a sign beside the track does; it
   turns a little with the pointer and leans with the scroll; and it comes from far off and goes out past the lens
   instead of fading where it stands. Only the numbers and where they are written: the browser draws it with a CSS
   transform, and where it can, the lap draws the same page in its own picture (panes.ts), from the same numbers. */

export type Side = "left" | "right" | "whole" | "foot" | "beside";
/** Degrees, as CSS turns them; `z` px towards the reader; `bend`, how far its ends curl (px, only in the picture);
    `ox`, `oy`: the point it turns about, in shares of the page. */
export type Pose3 = { yaw: number; pitch: number; z: number; bend: number; ox: number; oy: number };
export type Seen = {
  /** How much of it is there (0–1), and which way it is on: 1 coming, -1 going (panels.ts). */
  at: number;
  way: 1 | -1;
  /** The pointer, -1 to 1 across and down. */
  x: number;
  y: number;
  /** How fast the page is scrolled, -1 to 1. */
  speed: number;
  /** Whether it may stand turned at all: not on a phone, nor where it is longer than the screen. */
  free: boolean;
};

/** How far the reader's eye is from the page, in px: CSS's `perspective` (lap.css says the same). */
export const LENS_PX = 1200;
/** How each side's page stands at rest, and what it is hinged on: its words' outer edge, so that they keep to the margin the header has. */
const STANDS: Record<Side, Pick<Pose3, "yaw" | "pitch" | "ox" | "oy">> = {
  left: { yaw: 9, pitch: 0, ox: 0.033, oy: 0.5 },
  beside: { yaw: 10, pitch: 0, ox: 0.033, oy: 0.5 },
  right: { yaw: -9, pitch: 0, ox: 0.967, oy: 0.5 },
  // A name along the foot leans back, over the ground the car stands on.
  foot: { yaw: 0, pitch: 11, ox: 0.033, oy: 0.86 },
  whole: { yaw: 0, pitch: 0, ox: 0.5, oy: 0.5 },
};
/** How far the pointer and the scroll turn it (degrees). */
const TURNS = { yaw: 3.2, pitch: 2.4, scroll: 2.6 };
/** Where it comes from, and where it goes to. */
const FAR = -1500;
const NEAR = 620;
/** How far the ends of a page on its way curl. */
const CURL = 150;

export function pose3(side: Side, s: Seen): Pose3 {
  const stands = STANDS[side];
  const gone = 1 - s.at;
  const z = gone === 0 ? 0 : s.way > 0 ? FAR * gone ** 1.5 : NEAR * gone;
  const bend = -s.way * CURL * gone;
  if (!s.free) return { yaw: 0, pitch: 0, z, bend, ox: stands.ox, oy: stands.oy };
  // The skills stand all round the screen: turned as far as the others, they would leave it.
  const [x, y] = side === "whole" ? [0.7 * s.x, 0.7 * s.y] : [s.x, s.y];
  // On its way it turns to face the lens it flies by.
  return { yaw: s.at * stands.yaw + TURNS.yaw * x, pitch: s.at * stands.pitch - TURNS.pitch * y - TURNS.scroll * s.speed, z, bend: bend + 26 * s.speed, ox: stands.ox, oy: stands.oy };
}

const RAD = Math.PI / 180;
/** Where a point of a page `w` × `h` px is seen, and how much smaller than it is (over 1: smaller), as CSS has it. */
export function project(p: Pose3, x: number, y: number, w: number, h: number): [x: number, y: number, away: number] {
  const [ox, oy] = [p.ox * w, p.oy * h];
  const [a, b] = [x - ox, y - oy];
  const x1 = a * Math.cos(p.yaw * RAD);
  const z1 = -a * Math.sin(p.yaw * RAD);
  const y2 = b * Math.cos(p.pitch * RAD) - z1 * Math.sin(p.pitch * RAD);
  const z2 = b * Math.sin(p.pitch * RAD) + z1 * Math.cos(p.pitch * RAD) + p.z;
  const away = 1 - z2 / LENS_PX;
  return [w / 2 + (x1 + ox - w / 2) / away, h / 2 + (y2 + oy - h / 2) / away, away];
}

const flat = (p: Pose3) => Math.abs(p.yaw) < 0.02 && Math.abs(p.pitch) < 0.02 && Math.abs(p.z) < 0.5;
/** The same as a CSS transform. */
export const css = (p: Pose3) => (flat(p) ? "none" : `translateZ(${p.z.toFixed(1)}px) rotateX(${p.pitch.toFixed(2)}deg) rotateY(${p.yaw.toFixed(2)}deg)`);

/** A panel as the pages need it (panels.ts). */
export type Leaf = { el: HTMLElement; page: HTMLElement; side: Side; at: number; way: 1 | -1; tall: boolean; /** What is turned: the page, or the canvas it is drawn on (panes.ts). */ mover: HTMLElement; pose?: Pose3; css?: string };

/** The fastest scroll that still leans a page further, in screens a second. */
const FAST = 3;

export function createPages(leaves: readonly Leaf[]) {
  const wide = matchMedia("(min-width: 60rem) and (min-height: 34rem)");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let speed = 0;
  let was = NaN;
  return {
    /** Turns every page on show; `scroll` in screens. Says whether any of them has moved. */
    step(scroll: number, x: number, y: number, dt: number): boolean {
      const now = dt > 0 && Number.isFinite(was) ? Math.min(1, Math.max(-1, (scroll - was) / dt / FAST)) : 0;
      was = scroll;
      speed += (now - speed) * (1 - Math.exp(-7 * Math.min(dt, 0.1)));
      if (Math.abs(speed) < 0.002) speed = 0;
      let moved = false;
      for (const l of leaves) {
        if (l.at === 0) continue;
        const free = wide.matches && !calm.matches && !l.tall && !l.el.hasAttribute("data-middle");
        const pose = calm.matches ? { ...pose3(l.side, { at: 1, way: 1, x: 0, y: 0, speed: 0, free: false }) } : pose3(l.side, { at: l.at, way: l.way, x, y, speed, free });
        const to = css(pose);
        l.pose = pose;
        if (to === l.css) continue;
        moved = true;
        l.css = to;
        l.mover.style.transformOrigin = `${pose.ox * 100}% ${pose.oy * 100}%`;
        l.mover.style.transform = to;
      }
      return moved;
    },
  };
}
