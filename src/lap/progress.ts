/** Frame-rate independent damping towards b: lerp(a, b, 1 − e^(−k·dt)). */
export const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

/** How quickly the lap follows the scroll. */
const K = 2.6;
/** The longest frame the lap moves for: a stalled tab picks up where it was, not with a leap. */
const MAX_DT = 0.1;
/** Close enough to land on: the lap's ends are exactly 0 and 1. */
const SETTLE = 1e-5;

/** Scroll progress, damped: `target` is where the scroll is, `value` is where the camera is, and
    `velocity` is progress per second. */
export class Progress {
  target = 0;
  value = 0;
  velocity = 0;

  snap() {
    this.value = this.target;
    this.velocity = 0;
  }

  step(dt: number) {
    const d = Math.min(Math.max(dt, 0), MAX_DT);
    const before = this.value;
    this.value = Math.abs(this.target - this.value) < SETTLE ? this.target : damp(this.value, this.target, K, d);
    this.velocity = d > 0 ? (this.value - before) / d : 0;
  }
}

/** Stiffness of the pointer parallax; critically damped, so it eases in and never overshoots. */
const W = Math.sqrt(16);
const SUBSTEP = 1 / 240;

/** One critically damped step towards `to`, solved exactly: x(t) = to + (c1 + c2·t)·e^(−W·t). */
function settle(x: number, v: number, to: number, h: number): [number, number] {
  const c1 = x - to;
  const c2 = v + W * c1;
  const e = Math.exp(-W * h);
  return [to + (c1 + c2 * h) * e, (v - W * c2 * h) * e];
}

/** The pointer parallax: a critically damped spring in two axes, integrated in 1/240 s substeps. */
export class Spring2 {
  x = 0;
  y = 0;
  private vx = 0;
  private vy = 0;

  step(tx: number, ty: number, dt: number) {
    let left = Math.min(Math.max(dt, 0), MAX_DT);
    while (left > 1e-9) {
      const h = Math.min(SUBSTEP, left);
      [this.x, this.vx] = settle(this.x, this.vx, tx, h);
      [this.y, this.vy] = settle(this.y, this.vy, ty, h);
      left -= h;
    }
  }
}
