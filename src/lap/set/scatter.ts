import { Vector2, Vector4 } from "three";

/* What scatters the particles: the pointer (or a finger) going by, which leaves a few puffs of moving air behind it that
   spread and settle; and the car, as it comes down or is launched. Every kind of particle shares the one air. */

/** The air at the pointer, and what it has left behind it. */
export const PUFFS = 9;
export const SCATTER = {
  /** Each: where in the picture (clip coordinates), how hard it pushes (0–1), and how wide it is (picture heights). */
  uPuffs: { value: Array.from({ length: PUFFS }, () => new Vector4()) },
  /** And which way it goes. */
  uPuffWay: { value: Array.from({ length: PUFFS }, () => new Vector2()) },
  uShape: { value: 1.6 },
  /** The burst from the car: how far out it has come (m), and how hard it is, 0–1. */
  uBlast: { value: new Vector2() },
};

/** How fast the pointer goes to push as hard as it can, in picture heights a second. */
const FULL = 1.1;
/** How long one puff is fed before the next begins (s), and how quickly it dies down (per second). */
const FED = 0.16;
const SETTLES = 2.2;
const WIDE = 0.17;
/** Less than this can't be seen. */
const LEAST = 0.004;

type At = readonly [x: number, y: number];

export function createScatter() {
  const { value: puffs } = SCATTER.uPuffs;
  const { value: ways } = SCATTER.uPuffWay;
  let was: At | null = null;
  let live = 0;
  let fed = 0;
  let alive = false;
  for (const p of puffs) p.set(0, 0, 0, WIDE);
  return {
    get alive() {
      return alive;
    },
    /** The pointer is `at` now, 0–1 each way with up being up, or not over the picture (null). */
    step(at: At | null, aspect: number, dt: number) {
      SCATTER.uShape.value = aspect;
      if (dt <= 0) return;
      const step = Math.min(dt, 0.05);
      const from = was;
      was = at;
      const [dx, dy] = at && from ? [(at[0] - from[0]) * aspect, at[1] - from[1]] : [0, 0];
      const far = Math.hypot(dx, dy);
      for (const [i, p] of puffs.entries()) {
        if (i === live && far > 0) continue;
        p.z *= Math.exp(-SETTLES * step);
        // The air spreads as it slows.
        p.w += 0.05 * step;
        if (p.z < LEAST) p.z = 0;
      }
      if (far > 0 && at) {
        fed += step;
        if (fed > FED) {
          // This one is left behind, and the next grows from nothing: nothing jumps.
          fed = 0;
          live = (live + 1) % PUFFS;
          puffs[live].set(0, 0, 0, WIDE);
        }
        const p = puffs[live];
        if (p.z === 0) p.w = WIDE;
        const want = Math.min(1, far / dt / FULL);
        p.set(at[0] * 2 - 1, at[1] * 2 - 1, p.z + (want - p.z) * (1 - Math.exp(-12 * step)), p.w);
        ways[live].set(dx / far, dy / far);
      }
      alive = puffs.some((p) => p.z > 0);
    },
    /** `seconds` since the car came down or was launched; NaN when neither. */
    burst(seconds: number) {
      SCATTER.uBlast.value.set(...blastAt(seconds));
    },
  };
}

/** The burst: how far out it has come, and how hard it still is. It has settled as the landing has. */
export function blastAt(seconds: number): [far: number, hard: number] {
  if (!(seconds >= 0)) return [0, 0];
  const over = Math.max(0, 1 - seconds / 1.5);
  return [13 * (1 - Math.exp(-2.4 * seconds)), Math.min(1, seconds / 0.06) * over * over];
}

/** `blasted(p, kind)`: a point round the car (in metres, the car in the middle), thrown outward by the burst.
    `scattered(at, kind)`: a point's clip position, pushed aside by the pointer's air. `kind`, 0–1, is its own. */
export const SCATTERS = /* glsl */ `
  uniform vec4 uPuffs[${PUFFS}];
  uniform vec2 uPuffWay[${PUFFS}];
  uniform float uShape;
  uniform vec2 uBlast;
  vec3 blasted(vec3 p, float kind) {
    if (uBlast.y <= 0.0) return p;
    float r = max(length(p), 0.3);
    float hit = smoothstep(0.0, 2.5, uBlast.x - r) * uBlast.y / (1.0 + 0.09 * r * r);
    vec3 off = normalize(p + vec3(0.0, 0.35, 0.0)) + 0.5 * vec3(sin(kind * 91.0), 0.8 + 0.6 * sin(kind * 47.0), cos(kind * 73.0));
    return p + off * hit * (1.2 + 2.2 * kind);
  }
  vec4 scattered(vec4 at, float kind) {
    if (at.w <= 0.0) return at;
    vec2 seen = at.xy / at.w;
    vec2 push = vec2(0.0);
    for (int i = 0; i < ${PUFFS}; i++) {
      vec4 puff = uPuffs[i];
      if (puff.z <= 0.0) continue;
      vec2 off = (seen - puff.xy) * vec2(uShape, 1.0) * 0.5;
      float d = length(off);
      float hit = puff.z * exp(-d * d / (puff.w * puff.w));
      // Out of its way, along with it a little, and curling in behind it.
      vec2 out_ = off / max(d, 0.004);
      push += hit * (out_ * 0.8 + uPuffWay[i] * 0.55 + vec2(-out_.y, out_.x) * (kind - 0.5) * 1.1);
    }
    // The nearer go further, and no two the same way.
    push *= (0.1 + 0.2 * fract(kind * 17.3)) * clamp(7.0 / at.w, 0.6, 1.5);
    return at + vec4(push * vec2(2.0 / uShape, 2.0) * at.w, 0.0, 0.0);
  }`;

