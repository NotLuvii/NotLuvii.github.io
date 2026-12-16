import { CatmullRomCurve3, Vector3 } from "three";
import type { Vec3 } from "./keyframes";

/* The circuit: one closed, original track, drawn clockwise seen from above, with travel up the main
   straight towards −z; the start and finish lines are both on the main straight. Everything on the lap is placed along it: the asphalt, the racing line (the
   site's thread), the landmarks and the camera. Distances are in metres. */

/** Asphalt width. */
export const TRACK_WIDTH = 12;

/** Control points, as [east, north] in metres; the curve starts at the first, on the main straight. */
const POINTS: [number, number][] = [
  [0, 0], // the main straight, past the start line
  [0, 255],
  [0, 510],
  [4, 608], // braking for turn 1
  [39, 666], // turn 1: a tight right-hander
  [108, 671],
  [186, 666],
  [265, 637], // the esses
  [343, 659],
  [421, 629],
  [500, 649],
  [564, 603], // onto the back straight
  [578, 510],
  [578, 78],
  [554, -10], // the bottom of the lap, heading west
  [461, -59],
  [274, -83],
  [15, -147], // the final corner, onto the main straight
  [0, -64],
];

/** Samples along the lap; tables below are indexed by arc length. */
const N = 2048;
const UP = new Vector3(0, 1, 0);

const curve = new CatmullRomCurve3(
  POINTS.map(([e, n]) => new Vector3(e, 0, -n)),
  true,
  "centripetal"
);
curve.arcLengthDivisions = 8000;
const length = curve.getLength();
const ds = length / N;

const pos: Vector3[] = [];
const tan: Vector3[] = [];
const right: Vector3[] = [];
for (let i = 0; i < N; i++) {
  pos.push(curve.getPointAt(i / N));
  const t = curve.getTangentAt(i / N);
  tan.push(t);
  right.push(new Vector3().crossVectors(t, UP).normalize());
}

const wrap = (i: number) => ((i % N) + N) % N;

/** Circular Gaussian smoothing of a table, σ in metres. */
function smooth(src: Float64Array, sigma: number): Float64Array {
  const r = Math.ceil((3 * sigma) / ds);
  const w = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-0.5 * (((k - r) * ds) / sigma) ** 2));
  const sum = w.reduce((a, b) => a + b, 0);
  const out = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[wrap(i + k)] * w[k + r];
    out[i] = acc / sum;
  }
  return out;
}

/** Signed curvature, 1/metres, positive for right-hand bends: how fast the heading turns right. */
const kappa = (() => {
  const h = 3;
  const raw = new Float64Array(N);
  for (let i = 0; i < N; i++) raw[i] = tan[wrap(i + h)].clone().sub(tan[wrap(i - h)]).dot(right[i]) / (2 * h * ds);
  return smooth(raw, 4);
})();

/** Linear interpolation in a table at lap position u (wrapping). */
function sample(table: Float64Array, u: number) {
  const f = (((u % 1) + 1) % 1) * N;
  const i = Math.floor(f);
  const t = f - i;
  return table[wrap(i)] * (1 - t) + table[wrap(i + 1)] * t;
}

const v = (a: Vector3): Vec3 => [a.x, a.y, a.z];

/** Metres from sample a forward to sample b, going round the lap. */
const along = (a: number, b: number) => wrap(b - a) * ds;
/** Metres from sample a to sample b, the short way round: negative when b comes before a. */
const signed = (a: number, b: number) => {
  const d = wrap(b - a);
  return (d > N / 2 ? d - N : d) * ds;
};

/** A corner: a stretch tighter than a 150 m radius turning one way, at least 10 m long (gentler bends
    are taken flat out, on the centreline). Its apex is its
    point of greatest curvature; a dip under 40 m inside it doesn't split it. Found by scanning once round
    the lap from a point that isn't in a corner, so the final corner isn't split across the start line. */
type Corner = { apex: number; start: number; end: number; sign: number };
const corners: Corner[] = (() => {
  const tight = 1 / 150;
  const bridge = Math.round(40 / ds);
  const k = (n: number) => kappa[wrap(i0 + n)];
  let i0 = 0;
  while (Math.abs(kappa[i0]) >= tight) i0++;
  const found: Corner[] = [];
  for (let n = 0; n < N; ) {
    if (Math.abs(k(n)) < tight) {
      n++;
      continue;
    }
    const sign = Math.sign(k(n));
    const start = n;
    let apex = wrap(i0 + n);
    let last = n;
    // Carry on through the corner, and across a dip under 40 m that turns the same way again after it.
    while (n < N) {
      if (Math.abs(k(n)) >= tight && Math.sign(k(n)) === sign) {
        if (Math.abs(k(n)) > Math.abs(kappa[apex])) apex = wrap(i0 + n);
        last = n;
      } else if (n - last > bridge || (Math.abs(k(n)) >= tight && Math.sign(k(n)) !== sign)) break;
      n++;
    }
    n = last + 1;
    if ((last - start + 1) * ds >= 10) found.push({ apex, start: wrap(i0 + start), end: wrap(i0 + last), sign });
  }
  return found.sort((x, y) => x.apex - y.apex);
})();

/** The racing line's offset from the centreline, in metres, positive to the right, built corner by
    corner: inside at the apex, outside 45–55 m before and after it (further for longer corners), so it
    swings outside, apex, outside, crossing the centreline about 30 m before each apex. Through esses
    (the next corner turning the other way within 150 m) the outside swing between the two is dropped:
    the line runs straight from one apex to the next, as a driver takes them. Off the corners it rides
    the centreline. */
const ESSES = 150;
const offset = (() => {
  const reach = TRACK_WIDTH / 2 - 0.75;
  const gauss = (d: number, w: number) => Math.exp(-0.5 * (d / w) ** 2);
  const sum = new Float64Array(N);
  corners.forEach((c, n) => {
    const prev = corners[(n + corners.length - 1) % corners.length];
    const next = corners[(n + 1) % corners.length];
    const essesIn = prev.sign !== c.sign && along(prev.apex, c.apex) < ESSES;
    const essesOut = next.sign !== c.sign && along(c.apex, next.apex) < ESSES;
    const half = Math.max(along(c.start, c.apex), along(c.apex, c.end));
    const out = Math.min(55, Math.max(45, half + 10));
    for (let i = 0; i < N; i++) {
      const d = signed(c.apex, i);
      if (Math.abs(d) > 200) continue;
      sum[i] += c.sign * (gauss(d, 22) - (essesIn ? 0 : gauss(d + out, 22)) - (essesOut ? 0 : gauss(d - out, 22)));
    }
  });
  const w = new Float64Array(N);
  for (let i = 0; i < N; i++) w[i] = reach * Math.tanh(1.2 * sum[i]);
  // A car can only cross the track so fast: at most 0.2 m sideways per metre, both ways round.
  const step = 0.2 * ds;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i <= N; i++) w[wrap(i)] = Math.min(w[wrap(i - 1)] + step, Math.max(w[wrap(i - 1)] - step, w[wrap(i)]));
    for (let i = N - 1; i >= 0; i--) w[i] = Math.min(w[wrap(i + 1)] + step, Math.max(w[wrap(i + 1)] - step, w[i]));
  }
  return smooth(w, 3);
})();

/** The corners, in lap order, each at its apex. `esses` marks one that follows a corner turning the
    other way within 150 m, so the line comes to it straight from that corner's apex. */
export const CORNERS: { u: number; name: string; esses: boolean }[] = corners.map((c, n) => {
  const prev = corners[(n + corners.length - 1) % corners.length];
  return { u: c.apex / N, name: `Turn ${n + 1}`, esses: prev.sign !== c.sign && along(prev.apex, c.apex) < ESSES };
});

export const circuit = {
  /** The lap's length in metres. */
  length,
  /** A point at lap position u (0…1, wrapping), `side` metres right of the centreline, `height` up. */
  at(u: number, side: number, height: number): Vec3 {
    const w = ((u % 1) + 1) % 1;
    const p = curve.getPointAt(w);
    const r = new Vector3().crossVectors(curve.getTangentAt(w), UP).normalize();
    return v(p.addScaledVector(r, side).addScaledVector(UP, height));
  },
  /** The direction of travel at u. */
  tangent(u: number): Vec3 {
    return v(curve.getTangentAt(((u % 1) + 1) % 1));
  },
  /** Signed curvature at u, 1/metres, positive for right-hand bends. */
  curvature: (u: number) => sample(kappa, u),
  /** The racing line's offset from the centreline at u, in metres, positive to the right. */
  line: (u: number) => sample(offset, u),
};

/** The pit lane: beside the bottom of the lap, from after the turn off the back straight to before the
    final corner, 30 m to the left of the centreline (outside the loop). The lap visits it after the
    sectors and before the finish, so its garages and the paddock behind them come in chapter order. */
export const PIT_LANE = (() => {
  const offBack = CORNERS[CORNERS.length - 2];
  const final = CORNERS[CORNERS.length - 1];
  return { from: offBack.u + 80 / length, to: final.u - 90 / length, side: -30 };
})();
