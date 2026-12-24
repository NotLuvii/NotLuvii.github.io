import { HalfFloatType, LinearFilter, ShaderMaterial, type Texture, Vector2, WebGLRenderTarget } from "three";
import { FULLSCREEN_VERT } from "./shaders";

/* The slipstream: the pointer moves through the picture as a car does through air, and what is behind it is drawn
   along, splits into its colours and settles. A small picture of how fast the air goes at each place (red and
   green: right and up, in frames a second) is carried on from frame to frame; the composite bends the scene by it. */

type At = readonly [x: number, y: number];

export const SLIP = {
  /** The fastest the air is taken along, in frames (the picture's own width, or height) a second. */
  most: 2.4,
  /** How far it bends the picture, in seconds of that speed. */
  bend: 0.036,
  /** How far apart it draws red and blue, the same way. */
  split: 0.0045,
  /** How quickly it settles, per second. */
  settles: 3.2,
  /** How wide the pointer's wake is, in picture heights. */
  wide: 0.06,
  /** How long after the pointer's last move it is still worth drawing, in seconds. */
  lasts: 1.5,
  /** The small picture's width. */
  size: 256,
};

export type Slip = {
  /** Where the pointer went in this frame, and how fast: the picture's own units, up being up. */
  from: [number, number];
  to: [number, number];
  pull: [number, number];
  /** The picture's shape, width over height. */
  aspect: number;
  dt: number;
  readonly alive: boolean;
  /** The pointer is `at` now, or not over the picture at all (null). */
  step(at: At | null, aspect: number, dt: number): void;
};

export function createSlip(): Slip {
  let was: At | null = null;
  let quiet = Infinity;
  const slip: Slip = {
    from: [0, 0],
    to: [0, 0],
    pull: [0, 0],
    aspect: 1,
    dt: 0,
    get alive() {
      return quiet < SLIP.lasts;
    },
    step(at, aspect, dt) {
      const from = was ?? at;
      was = at;
      slip.aspect = aspect;
      slip.dt = Math.min(dt, 0.05);
      const [dx, dy] = at && from ? [at[0] - from[0], at[1] - from[1]] : [0, 0];
      if (!(dx || dy) || dt <= 0) {
        quiet += dt;
        slip.pull = [0, 0];
        if (at) slip.from = slip.to = [at[0], at[1]];
        return;
      }
      quiet = 0;
      const k = Math.min(1 / dt, SLIP.most / Math.hypot(dx, dy));
      slip.pull = [dx * k, dy * k];
      slip.from = [from![0], from![1]];
      slip.to = [at![0], at![1]];
    },
  };
  return slip;
}

export type SlipPass = { material: ShaderMaterial; readonly texture: Texture; render(slip: Slip, draw: (m: ShaderMaterial, to: WebGLRenderTarget) => void): void; rest(): void; dispose(): void };

export function createSlipPass(): SlipPass {
  const target = () => new WebGLRenderTarget(SLIP.size, Math.round((SLIP.size * 9) / 16), { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  let [now, next] = [target(), target()];
  const material = new ShaderMaterial({
    name: "look:slip",
    uniforms: { tPrev: { value: null }, uFrom: { value: new Vector2() }, uTo: { value: new Vector2() }, uPull: { value: new Vector2() }, uAspect: { value: 1 }, uDt: { value: 0 }, uFresh: { value: 1 } },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tPrev;
      uniform vec2 uFrom, uTo, uPull;
      uniform float uAspect, uDt, uFresh;
      varying vec2 vUv;
      void main() {
        // The air carries itself along, and spreads a little.
        vec2 back = vUv - texture2D(tPrev, vUv).rg * uDt * 0.35;
        vec2 px = vec2(1.0, uAspect) / ${SLIP.size.toFixed(1)};
        vec2 v = texture2D(tPrev, back).rg * 0.6;
        v += 0.1 * (texture2D(tPrev, back + vec2(px.x, 0.0)).rg + texture2D(tPrev, back - vec2(px.x, 0.0)).rg);
        v += 0.1 * (texture2D(tPrev, back + vec2(0.0, px.y)).rg + texture2D(tPrev, back - vec2(0.0, px.y)).rg);
        v *= exp(-${SLIP.settles.toFixed(1)} * uDt) * (1.0 - uFresh);
        // Near the way the pointer went, it goes with the pointer.
        vec2 shape = vec2(uAspect, 1.0);
        vec2 a = (vUv - uFrom) * shape;
        vec2 b = (uTo - uFrom) * shape;
        float along = clamp(dot(a, b) / max(dot(b, b), 1e-8), 0.0, 1.0);
        float d = length(a - b * along) / ${SLIP.wide.toFixed(3)};
        v = mix(v, uPull, exp(-d * d) * (1.0 - exp(-14.0 * uDt)) * step(1e-6, dot(uPull, uPull)));
        gl_FragColor = vec4(v, 0.0, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  let fresh = true;
  return {
    material,
    get texture() {
      return now.texture;
    },
    render(slip, draw) {
      const u = material.uniforms;
      u.tPrev.value = now.texture;
      u.uFrom.value.set(...slip.from);
      u.uTo.value.set(...slip.to);
      u.uPull.value.set(...slip.pull);
      u.uAspect.value = slip.aspect;
      u.uDt.value = slip.dt;
      u.uFresh.value = fresh ? 1 : 0;
      fresh = false;
      draw(material, next);
      [now, next] = [next, now];
    },
    /** Its air has settled: the next move starts in still air. */
    rest() {
      fresh = true;
    },
    dispose() {
      now.dispose();
      next.dispose();
      material.dispose();
    },
  };
}
