import { DataUtils, HalfFloatType, LinearFilter, ShaderMaterial, type Texture, Vector2, type WebGLRenderer, WebGLRenderTarget } from "three";
import { FULLSCREEN_VERT } from "./shaders";

/* The water behind the pointer: a still surface on the glass, which the pointer draws a wake through as it goes and a
   click drops a stone into. The rings go out from there, cross each other and come to rest. It is the wave equation,
   on a small picture on the graphics card: at each place how high the water stands and how fast it rises. The
   composite can't show the water itself: only how its slopes bend the picture behind it. */

type At = readonly [x: number, y: number];

export const LIQUID = {
  /** How fast a ring goes out, in heights of the picture a second. */
  speed: 0.3,
  /** How quickly the water comes to rest, per second. */
  settles: 0.95,
  /** How wide the pointer presses, in heights, and how hard. */
  wide: 0.019,
  press: 26,
  /** Going slowly it presses so much harder, or its rings would hardly show; from so many heights a second on, no harder. */
  slow: 2.8,
  brisk: 1.2,
  /** Faster than its own rings, it leaves a wake instead, up on both sides of the way it went: how strong a one, against its press. */
  wake: 0.45,
  /** It presses and lets go so many times a second, or as often as it has gone so far (heights): each time is a ring. */
  beats: 6,
  every: 0.15,
  /** A click's stone: how wide its rings are, how far out they begin, and how deep it goes. */
  ring: 0.052,
  stone: 0.06,
  deep: 1.4,
  /** Cells down the picture. */
  cells: 256,
  /** The water goes on in steps of so many seconds, however many of them a frame takes: up to `most`. */
  step: 1 / 120,
  most: 4,
  /** How long after the pointer's last push it is worth drawing (s), the last `fades` of which it is let go level. */
  lasts: 2.9,
  fades: 1,
  /** On a computer that draws only a few frames a second its water runs slow: it is at rest after so long (s) all the same. */
  longest: 15,
};

export type Liquid = {
  /** Where the pointer went since the frame drawn before, across and up the picture (0–1). */
  from: [number, number];
  to: [number, number];
  /** How many steps the water goes on by in the frame being drawn. */
  steps: number;
  /** How far through its press and let go the pointer was when the frame began, and is at its end (turns). */
  beat: [number, number];
  /** 1 in the frame a stone falls in. */
  splashed: number;
  /** The picture's shape, width over height. */
  aspect: number;
  readonly alive: boolean;
  /** How much of it is seen: all, until it is let go level at the end. */
  readonly seen: number;
  /** The pointer is `at` now, or not over the picture at all (null). Not every frame is drawn, on a fast screen: what
      happens in one that is not is kept for the next that is. */
  step(at: At | null, aspect: number, dt: number): void;
  /** A frame is drawn: all that has happened since the last one goes into it. */
  draw(): void;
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

export function createLiquid(): Liquid {
  // Where it is, and where the water was last drawn up to.
  let is: At | null = null;
  let was: At | null = null;
  let quiet = Infinity;
  let clicked = false;
  let owed = 0;
  let turns = 0;
  const liquid: Liquid = {
    from: [0, 0],
    to: [0, 0],
    steps: 0,
    beat: [0, 0],
    splashed: 0,
    aspect: 1,
    get alive() {
      return quiet < LIQUID.lasts;
    },
    get seen() {
      return Math.min(1, Math.max(0, (LIQUID.lasts - quiet) / LIQUID.fades));
    },
    splash() {
      clicked = true;
    },
    step(at, aspect, dt) {
      liquid.aspect = aspect;
      owed += Math.max(0, dt);
      const moved = at !== null && is !== null && (at[0] !== is[0] || at[1] !== is[1]);
      if (!at) {
        // A click it was not there for is not kept for when it comes back.
        was = null;
        clicked = false;
      }
      is = at;
      was ??= at;
      // In the water's own time, which a frame longer than its steps holds back, so that its rings get where they are going;
      // but not without end where every frame is far longer.
      quiet = moved || clicked ? 0 : quiet + Math.max(Math.min(dt, LIQUID.most * LIQUID.step), (dt * LIQUID.lasts) / LIQUID.longest);
    },
    draw() {
      // Too soon for a step: the way it went, and its click, wait for the next one.
      const whole = Math.floor(owed / LIQUID.step + 1e-6);
      owed = Math.max(0, owed - whole * LIQUID.step);
      liquid.steps = Math.min(whole, LIQUID.most);
      liquid.splashed = liquid.steps && clicked ? 1 : 0;
      liquid.beat = [turns, turns];
      if (!liquid.steps || !is || !was) return;
      clicked = false;
      const moved = Math.hypot((is[0] - was[0]) * liquid.aspect, is[1] - was[1]);
      const before = turns % 1;
      turns = moved ? before + Math.max(liquid.steps * LIQUID.step * LIQUID.beats, moved / LIQUID.every) : before;
      liquid.beat = [before, turns];
      liquid.from = [was[0], was[1]];
      liquid.to = [is[0], is[1]];
      was = is;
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
  /** One cell of it, in uv. */
  readonly cell: Vector2;
  render(liquid: Liquid, draw: Draw): void;
  /** It has come to rest: the next push finds it level. */
  rest(): void;
  /** How high the water stands at a place (0–1 across and up). For the tests: it waits for the graphics card. */
  height(renderer: WebGLRenderer, at: At): number;
  resize(width: number, height: number): void;
  dispose(): void;
};

export function createLiquidPass(): LiquidPass {
  const target = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  let [now, next] = [target(), target()];
  const cell = new Vector2();
  const { speed, cells, step } = LIQUID;
  const wave = new ShaderMaterial({
    name: "look:liquid",
    uniforms: { tWater: { value: null as Texture | null }, uCell: { value: cell }, uFrom: { value: new Vector2() }, uTo: { value: new Vector2() }, uAspect: { value: 1 }, uPress: { value: 0 }, uWake: { value: 0 }, uStone: { value: 0 }, uFresh: { value: 1 } },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
    uniform sampler2D tWater;
    uniform vec2 uCell, uFrom, uTo;
    uniform float uAspect, uPress, uWake, uStone, uFresh;
    varying vec2 vUv;
    void main() {
      vec2 e = uCell;
      vec2 w = texture2D(tWater, vUv).rg * (1.0 - uFresh);
      // How far it is from level with the eight cells about it: weighed so that a ring goes out as fast every way, and stays round.
      float side = texture2D(tWater, vUv + vec2(e.x, 0.0)).r + texture2D(tWater, vUv - vec2(e.x, 0.0)).r
        + texture2D(tWater, vUv + vec2(0.0, e.y)).r + texture2D(tWater, vUv - vec2(0.0, e.y)).r;
      float corner = texture2D(tWater, vUv + e).r + texture2D(tWater, vUv - e).r
        + texture2D(tWater, vUv + vec2(e.x, -e.y)).r + texture2D(tWater, vUv + vec2(-e.x, e.y)).r;
      float pull = ((4.0 * side + corner) / 6.0) * (1.0 - uFresh) - w.r * (20.0 / 6.0);
      float rise = (w.g + pull * ${((speed * cells) ** 2 * step).toFixed(4)}) * ${Math.exp(-2 * LIQUID.settles * step).toFixed(6)};
      vec2 shape = vec2(uAspect, 1.0);
      // The way the pointer went in this step.
      vec2 a = (vUv - uFrom) * shape, b = (uTo - uFrom) * shape;
      float far = length(b);
      if (far > 1e-6) {
        // Along it and across it. Where one step's ends the next one's begins, and the two come to one smooth line: dabs
        // would leave beads, and every bead rings of its own.
        vec2 way = b / far;
        float s = dot(a, way), d = dot(a, vec2(-way.y, way.x)) / ${LIQUID.wide.toFixed(4)};
        vec2 ends = tanh(clamp(vec2(s, s - far) * ${(1.2 / LIQUID.wide).toFixed(3)}, -4.0, 4.0));
        rise -= (ends.x - ends.y) * 0.886 * (uPress * exp(-d * d) + uWake * cos(d * 3.0) * exp(-d * d / 4.4));
      }
      float high = w.r + rise * ${step.toFixed(6)};
      float r = length((vUv - uTo) * shape);
      high -= uStone * cos(r * ${((2 * Math.PI) / LIQUID.ring).toFixed(3)}) * exp(-r * r / ${(LIQUID.stone ** 2).toFixed(6)});
      // At the picture's edges it runs out, rather than come back.
      vec2 in_ = min(vUv, 1.0 - vUv) * shape;
      float shore = smoothstep(0.0, 0.05, min(in_.x, in_.y));
      gl_FragColor = vec4(vec2(high, rise) * mix(0.9, 1.0, shore), 0.0, 1.0);
    }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  let fresh = true;
  return {
    materials: [wave],
    cell,
    get texture() {
      return now.texture;
    },
    render(liquid, draw) {
      liquid.draw();
      const u = wave.uniforms;
      const n = liquid.steps;
      const along = (k: number): [number, number] => [liquid.from[0] + (liquid.to[0] - liquid.from[0]) * k, liquid.from[1] + (liquid.to[1] - liquid.from[1]) * k];
      const gone = Math.hypot((liquid.to[0] - liquid.from[0]) * liquid.aspect, liquid.to[1] - liquid.from[1]) / Math.max(n, 1);
      u.uAspect.value = liquid.aspect;
      for (let i = 0; i < n; i++) {
        u.uFrom.value.set(...along(i / n));
        u.uTo.value.set(...along((i + 1) / n));
        // A place is pressed as hard whether the pointer goes by it in one step or in ten.
        const turn = liquid.beat[0] + ((liquid.beat[1] - liquid.beat[0]) * (i + 0.5)) / n;
        const press = LIQUID.press * (1 + LIQUID.slow * Math.max(0, 1 - gone / step / LIQUID.brisk));
        const fast = 0.85 * Math.min(1, Math.max(0, (gone / step - speed) / (3 * speed)));
        u.uPress.value = press * (1 - fast) * Math.cos(2 * Math.PI * turn);
        u.uWake.value = press * fast * LIQUID.wake;
        u.uStone.value = i ? 0 : liquid.splashed * LIQUID.deep;
        u.uFresh.value = fresh ? 1 : 0;
        u.tWater.value = now.texture;
        draw(wave, next);
        [now, next] = [next, now];
        fresh = false;
      }
    },
    rest() {
      fresh = true;
    },
    height(renderer, [x, y]) {
      if (fresh) return 0;
      const px = new Uint16Array(4);
      renderer.readRenderTargetPixels(now, Math.min(now.width - 1, Math.floor(x * now.width)), Math.min(now.height - 1, Math.floor(y * now.height)), 1, 1, px);
      return DataUtils.fromHalfFloat(px[0]);
    },
    resize(width, height) {
      const size = grid(width, height, cells);
      for (const t of [now, next]) t.setSize(...size);
      cell.set(1 / size[0], 1 / size[1]);
      fresh = true;
    },
    dispose() {
      now.dispose();
      next.dispose();
      wave.dispose();
    },
  };
}

/** The composite's part. `slopeAt`: how the water leans there, across and up. Sampled smoothly, as its cells are
    several of the screen's pixels wide. */
export const LIQUID_GLSL = /* glsl */ `
  uniform sampler2D tLiquid;
  uniform vec2 uCell;
  // Through the sixteen cells round it, in four looks (a cubic B-spline).
  float highAt(vec2 uv) {
    vec2 p = uv / uCell - 0.5;
    vec2 i = floor(p), f = p - i, g = 1.0 - f;
    vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 3.0 * f * f * (2.0 - f)) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
    vec2 a = w0 + w1, b = w2 + w3;
    vec2 l = (i - 0.5 + w1 / a) * uCell, h = (i + 1.5 + w3 / b) * uCell;
    return a.y * (a.x * texture2D(tLiquid, l).r + b.x * texture2D(tLiquid, vec2(h.x, l.y)).r)
      + b.y * (a.x * texture2D(tLiquid, vec2(l.x, h.y)).r + b.x * texture2D(tLiquid, h).r);
  }
  vec2 slopeAt(vec2 uv) {
    // Level, and not about to rise: most of the picture, most of the time.
    vec2 w = abs(texture2D(tLiquid, uv).rg);
    if (w.x + w.y * 0.03 < 0.0015) return vec2(0.0);
    vec2 e = uCell;
    vec2 s = vec2(highAt(uv + vec2(e.x, 0.0)) - highAt(uv - vec2(e.x, 0.0)), highAt(uv + vec2(0.0, e.y)) - highAt(uv - vec2(0.0, e.y)));
    // However steep, it bends no further than so much: past that the picture would tear.
    return s / (1.0 + 1.2 * length(s));
  }`;
