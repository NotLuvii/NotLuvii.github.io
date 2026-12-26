import { HalfFloatType, LinearFilter, ShaderMaterial, type Texture, Vector2, WebGLRenderTarget } from "three";
import { FULLSCREEN_VERT } from "./shaders";

/* The liquid behind the pointer: a small fluid, solved on the graphics card at every frame something of it moves
   (Jos Stam's "stable fluids"). One small picture holds how fast it flows at each place, kept from piling up or
   thinning out by a second one, its pressure; a finer one holds how deep the liquid stands. The composite draws
   that depth as clear liquid with a skin: it bends the picture, takes the section's colour and catches the light. */

type At = readonly [x: number, y: number];

export const LIQUID = {
  /** The fastest it is pushed, in heights of the picture a second. */
  most: 3.2,
  /** How much of the pointer's speed it takes on. */
  takes: 0.62,
  /** How strongly its eddies keep turning. */
  swirls: 9,
  /** How quickly it comes to rest, and how quickly it dries, per second. */
  settles: 1.1,
  dries: 1.7,
  /** How wide the pointer pushes, and how wide a line it leaves, in heights. */
  wide: 0.05,
  line: 0.021,
  /** The depths between which its edge lies: under the first there is nothing to see. */
  edge: [0.1, 0.2] as const,
  /** A click throws it outward this fast, from a drop this wide. */
  throws: 1.5,
  drop: 0.042,
  /** It dries sooner in some places than in others, by this much, and so comes apart into drops this far from each
      other (in heights). */
  uneven: 0.75,
  drops: 0.042,
  /** Cells down the picture: of its flow, and of its depth. */
  flow: 90,
  depth: 320,
  /** How many times a frame its pressure is evened out. */
  rounds: 10,
};

export type Liquid = {
  /** Where the pointer went in this frame, and how fast it pushes (heights a second). The picture's own units, up being up. */
  from: [number, number];
  to: [number, number];
  push: [number, number];
  /** 1 in the frame of a click. */
  splashed: number;
  /** The picture's shape, width over height. */
  aspect: number;
  dt: number;
  readonly alive: boolean;
  /** The pointer is `at` now, or not over the picture at all (null). */
  step(at: At | null, aspect: number, dt: number): void;
  splash(): void;
};

/** The pointer, a moment behind the hand and without its corners: how much of the way is left after a second is e to
    the minus this. */
const FOLLOWS = 34;
export function createFollower() {
  let at: At | null = null;
  return (to: At | null, dt: number): At | null => {
    if (!to || !at) return (at = to);
    const k = 1 - Math.exp(-FOLLOWS * dt);
    const [x, y] = [at[0] + (to[0] - at[0]) * k, at[1] + (to[1] - at[1]) * k];
    // Within a fifth of a pixel it is there.
    return (at = Math.hypot(to[0] - x, to[1] - y) < 1.5e-4 ? to : [x, y]);
  };
}

/** How long after its last push it is still worth drawing: until all of it is under its edge, in seconds. */
const LASTS = -Math.log(LIQUID.edge[0]) / LIQUID.dries + 0.1;

export function createLiquid(): Liquid {
  let was: At | null = null;
  let quiet = Infinity;
  let clicked = false;
  const liquid: Liquid = {
    from: [0, 0],
    to: [0, 0],
    push: [0, 0],
    splashed: 0,
    aspect: 1,
    dt: 0,
    get alive() {
      return quiet < LASTS;
    },
    splash() {
      clicked = true;
    },
    step(at, aspect, dt) {
      const from = was ?? at;
      was = at;
      liquid.aspect = aspect;
      liquid.dt = Math.min(dt, 0.033);
      liquid.splashed = clicked && at ? 1 : 0;
      clicked = false;
      const [dx, dy] = at && from ? [(at[0] - from[0]) * aspect, at[1] - from[1]] : [0, 0];
      if (!(dx || dy) || dt <= 0) {
        quiet = liquid.splashed ? 0 : quiet + dt;
        liquid.push = [0, 0];
        if (at) liquid.from = liquid.to = [at[0], at[1]];
        return;
      }
      quiet = 0;
      const k = Math.min(1 / dt, LIQUID.most / Math.hypot(dx, dy));
      liquid.push = [dx * k, dy * k];
      liquid.from = [from![0], from![1]];
      liquid.to = [at![0], at![1]];
    },
  };
  return liquid;
}

/** The cells of a picture `down` cells high: square ones, but on a very wide screen. */
export const grid = (width: number, height: number, down: number): [number, number] => [Math.round(down * Math.min(2.6, width / height)), down];

type Draw = (m: ShaderMaterial, to: WebGLRenderTarget) => void;
export type LiquidPass = {
  materials: ShaderMaterial[];
  readonly texture: Texture;
  /** One cell of its depth, in uv. */
  readonly cell: Vector2;
  render(liquid: Liquid, draw: Draw): void;
  /** It has run dry: the next push starts with nothing there. */
  rest(): void;
  resize(width: number, height: number): void;
  dispose(): void;
};

const pass = (name: string, uniforms: Record<string, { value: unknown }>, fragmentShader: string) =>
  new ShaderMaterial({ name: `look:liquid-${name}`, uniforms, vertexShader: FULLSCREEN_VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });

/** How near a place is to the way the pointer went in this frame: a bell curve, `wide` heights across. */
const NEAR = /* glsl */ `
  uniform vec2 uFrom, uTo;
  uniform float uAspect;
  float near(vec2 uv, float wide) {
    vec2 shape = vec2(uAspect, 1.0);
    vec2 a = (uv - uFrom) * shape;
    vec2 b = (uTo - uFrom) * shape;
    float along = clamp(dot(a, b) / max(dot(b, b), 1e-8), 0.0, 1.0);
    float d = length(a - b * along) / wide;
    return exp(-d * d);
  }`;

export function createLiquidPass(): LiquidPass {
  const target = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  const pair = () => ({ now: target(), next: target() });
  type Pair = ReturnType<typeof pair>;
  const turn = (p: Pair) => ([p.now, p.next] = [p.next, p.now]);
  const flow = pair();
  const pressure = pair();
  const depth = pair();
  const divergence = target();
  const px = { value: new Vector2() };
  const cell = new Vector2();
  // What every pass is told of the pointer, once.
  const way = { uFrom: { value: new Vector2() }, uTo: { value: new Vector2() }, uAspect: { value: 1 }, uDt: { value: 0 }, uFresh: { value: 1 }, uSplash: { value: 0 } };
  const push = { value: new Vector2() };
  const map = () => ({ value: null as Texture | null });

  const carry = pass("carry", { tFlow: map(), uPush: push, uPx: px, ...way }, /* glsl */ `
    uniform sampler2D tFlow;
    uniform vec2 uPush, uPx;
    uniform float uDt, uFresh, uSplash;
    varying vec2 vUv;
    ${NEAR}
    float turns(vec2 uv) {
      return 0.5 * (texture2D(tFlow, uv + vec2(uPx.x, 0.0)).g - texture2D(tFlow, uv - vec2(uPx.x, 0.0)).g
        - texture2D(tFlow, uv + vec2(0.0, uPx.y)).r + texture2D(tFlow, uv - vec2(0.0, uPx.y)).r);
    }
    void main() {
      vec2 back = vUv - texture2D(tFlow, vUv).rg * uDt / vec2(uAspect, 1.0);
      vec2 v = texture2D(tFlow, back).rg * exp(-${LIQUID.settles.toFixed(2)} * uDt) * (1.0 - uFresh);
      // Near the way the pointer went, it goes along.
      float by = near(vUv, ${LIQUID.wide.toFixed(4)}) * step(1e-6, dot(uPush, uPush));
      v = mix(v, uPush * ${LIQUID.takes.toFixed(2)}, by * (1.0 - exp(-30.0 * uDt)));
      // Its eddies are smoothed away at every step a little: they are given that back.
      float t = turns(vUv);
      vec2 up = vec2(abs(turns(vUv + vec2(0.0, uPx.y))) - abs(turns(vUv - vec2(0.0, uPx.y))), abs(turns(vUv - vec2(uPx.x, 0.0))) - abs(turns(vUv + vec2(uPx.x, 0.0))));
      v += up / (length(up) + 1e-4) * t * ${LIQUID.swirls.toFixed(1)} * uDt * (1.0 - uFresh);
      vec2 out1 = (vUv - uTo) * vec2(uAspect, 1.0);
      v += uSplash * ${LIQUID.throws.toFixed(2)} * out1 / ${LIQUID.drop.toFixed(3)} * exp(-dot(out1, out1) / ${(LIQUID.drop ** 2 * 2).toFixed(6)});
      gl_FragColor = vec4(v, 0.0, 1.0);
    }`);
  const spread = pass("spread", { tFlow: map(), uPx: px }, /* glsl */ `
    uniform sampler2D tFlow;
    uniform vec2 uPx;
    varying vec2 vUv;
    void main() {
      float r = texture2D(tFlow, vUv + vec2(uPx.x, 0.0)).r - texture2D(tFlow, vUv - vec2(uPx.x, 0.0)).r;
      float u = texture2D(tFlow, vUv + vec2(0.0, uPx.y)).g - texture2D(tFlow, vUv - vec2(0.0, uPx.y)).g;
      gl_FragColor = vec4(0.5 * (r + u), 0.0, 0.0, 1.0);
    }`);
  const even = pass("even", { tPressure: map(), tSpread: map(), uPx: px, uKeep: { value: 1 } }, /* glsl */ `
    uniform sampler2D tPressure, tSpread;
    uniform vec2 uPx;
    uniform float uKeep;
    varying vec2 vUv;
    void main() {
      float p = texture2D(tPressure, vUv + vec2(uPx.x, 0.0)).r + texture2D(tPressure, vUv - vec2(uPx.x, 0.0)).r
        + texture2D(tPressure, vUv + vec2(0.0, uPx.y)).r + texture2D(tPressure, vUv - vec2(0.0, uPx.y)).r;
      gl_FragColor = vec4(0.25 * (p * uKeep - texture2D(tSpread, vUv).r), 0.0, 0.0, 1.0);
    }`);
  const settle = pass("settle", { tFlow: map(), tPressure: map(), uPx: px }, /* glsl */ `
    uniform sampler2D tFlow, tPressure;
    uniform vec2 uPx;
    varying vec2 vUv;
    void main() {
      vec2 lean = vec2(
        texture2D(tPressure, vUv + vec2(uPx.x, 0.0)).r - texture2D(tPressure, vUv - vec2(uPx.x, 0.0)).r,
        texture2D(tPressure, vUv + vec2(0.0, uPx.y)).r - texture2D(tPressure, vUv - vec2(0.0, uPx.y)).r);
      gl_FragColor = vec4(texture2D(tFlow, vUv).rg - 0.5 * lean, 0.0, 1.0);
    }`);
  const pour = pass("pour", { tFlow: map(), tDepth: map(), uCell: { value: cell }, ...way }, /* glsl */ `
    uniform sampler2D tFlow, tDepth;
    uniform float uDt, uFresh, uSplash;
    uniform vec2 uCell;
    varying vec2 vUv;
    ${NEAR}
    void main() {
      vec2 back = vUv - texture2D(tFlow, vUv).rg * uDt / vec2(uAspect, 1.0);
      // Thin places dry first, and what is left draws together.
      vec2 at = vUv * vec2(uAspect, 1.0) / ${LIQUID.drops.toFixed(4)};
      float lumps = 0.5 + 0.25 * (sin(at.x * 2.1 + 1.7 * sin(at.y * 1.3)) + sin(at.y * 2.4 + 1.9 * sin(at.x * 1.1 + 2.0)));
      float was = texture2D(tDepth, back).r;
      float round1 = 0.25 * (texture2D(tDepth, back + vec2(uCell.x, 0.0)).r + texture2D(tDepth, back - vec2(uCell.x, 0.0)).r
        + texture2D(tDepth, back + vec2(0.0, uCell.y)).r + texture2D(tDepth, back - vec2(0.0, uCell.y)).r);
      was = mix(was, round1, 1.0 - exp(-9.0 * uDt));
      float h = was * exp(-${LIQUID.dries.toFixed(2)} * (1.0 + ${LIQUID.uneven.toFixed(2)} * (1.0 - 2.0 * lumps) * step(lumps, 0.5) + ${(LIQUID.uneven * 0.4).toFixed(2)} * (1.0 - 2.0 * lumps) * step(0.5, lumps)) * uDt) * (1.0 - uFresh);
      vec2 way = (uTo - uFrom) * vec2(uAspect, 1.0);
      // A hand at rest pours nothing; a slow one, a thinner line.
      float speed = clamp(length(way) / max(uDt, 1e-3) / 0.5, 0.0, 1.0);
      h = max(h, near(vUv, ${LIQUID.line.toFixed(4)} * (0.55 + 0.45 * speed)) * step(1e-5, speed));
      vec2 drop = (vUv - uTo) * vec2(uAspect, 1.0) / ${LIQUID.drop.toFixed(3)};
      gl_FragColor = vec4(max(h, uSplash * exp(-dot(drop, drop))), 0.0, 0.0, 1.0);
    }`);

  let fresh = true;
  return {
    materials: [carry, spread, even, settle, pour],
    cell,
    get texture() {
      return depth.now.texture;
    },
    render(liquid, draw) {
      way.uFrom.value.set(...liquid.from);
      way.uTo.value.set(...liquid.to);
      way.uAspect.value = liquid.aspect;
      way.uDt.value = liquid.dt;
      way.uFresh.value = fresh ? 1 : 0;
      way.uSplash.value = liquid.splashed;
      push.value.set(...liquid.push);
      carry.uniforms.tFlow.value = flow.now.texture;
      draw(carry, flow.next);
      turn(flow);
      spread.uniforms.tFlow.value = flow.now.texture;
      draw(spread, divergence);
      even.uniforms.tSpread.value = divergence.texture;
      for (let i = 0; i < LIQUID.rounds; i++) {
        even.uniforms.tPressure.value = pressure.now.texture;
        // It starts from the last frame's, a little eased.
        even.uniforms.uKeep.value = i ? 1 : fresh ? 0 : 0.8;
        draw(even, pressure.next);
        turn(pressure);
      }
      settle.uniforms.tFlow.value = flow.now.texture;
      settle.uniforms.tPressure.value = pressure.now.texture;
      draw(settle, flow.next);
      turn(flow);
      pour.uniforms.tFlow.value = flow.now.texture;
      pour.uniforms.tDepth.value = depth.now.texture;
      draw(pour, depth.next);
      turn(depth);
      fresh = false;
    },
    rest() {
      fresh = true;
    },
    resize(width, height) {
      const size = grid(width, height, LIQUID.flow);
      for (const t of [flow.now, flow.next, pressure.now, pressure.next, divergence]) t.setSize(...size);
      const fine = grid(width, height, LIQUID.depth);
      for (const t of [depth.now, depth.next]) t.setSize(...fine);
      px.value.set(1 / size[0], 1 / size[1]);
      cell.set(1 / fine[0], 1 / fine[1]);
      fresh = true;
    },
    dispose() {
      for (const t of [flow.now, flow.next, pressure.now, pressure.next, depth.now, depth.next, divergence]) t.dispose();
      for (const m of [carry, spread, even, settle, pour]) m.dispose();
    },
  };
}

/** The composite's part. `skin`: x and y, how the surface leans; z, how deep it stands. Sampled smoothly, as its
    cells are several of the screen's pixels wide. */
export const LIQUID_GLSL = /* glsl */ `
  uniform sampler2D tLiquid;
  uniform vec2 uCell;
  uniform vec3 uHue;
  // How high its skin stands: round like a drop's, so steep at the edge. Through the sixteen cells round it, in four looks (a cubic B-spline).
  float deepAt(vec2 uv) {
    vec2 p = uv / uCell - 0.5;
    vec2 i = floor(p), f = p - i, g = 1.0 - f;
    vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 3.0 * f * f * (2.0 - f)) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
    vec2 a = w0 + w1, b = w2 + w3;
    vec2 l = (i - 0.5 + w1 / a) * uCell, h = (i + 1.5 + w3 / b) * uCell;
    float d = a.y * (a.x * texture2D(tLiquid, l).r + b.x * texture2D(tLiquid, vec2(h.x, l.y)).r)
      + b.y * (a.x * texture2D(tLiquid, vec2(l.x, h.y)).r + b.x * texture2D(tLiquid, h).r);
    return pow(clamp((d - ${LIQUID.edge[0].toFixed(3)}) / ${(1 - LIQUID.edge[0]).toFixed(3)}, 0.0, 1.0), 0.6);
  }
  vec3 skinAt(vec2 uv) {
    if (texture2D(tLiquid, uv).r < ${(LIQUID.edge[0] * 0.4).toFixed(3)}) return vec3(0.0);
    vec2 e = uCell;
    vec4 h = vec4(deepAt(uv + vec2(e.x, 0.0)), deepAt(uv - vec2(e.x, 0.0)), deepAt(uv + vec2(0.0, e.y)), deepAt(uv - vec2(0.0, e.y)));
    return vec3(h.x - h.y, h.z - h.w, dot(h, vec4(0.25)));
  }`;
