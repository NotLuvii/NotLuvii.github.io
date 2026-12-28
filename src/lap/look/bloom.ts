import { AdditiveBlending, HalfFloatType, LinearFilter, NoBlending, ShaderMaterial, Vector2, WebGLRenderTarget, type Texture } from "three";
import type { Tier } from "../tier";
import { FULLSCREEN_VERT } from "./shaders";

/** Bloom (spec 6.4): only what's brighter than white glows (lamps, trails, glints on the car), with
    a soft knee so it doesn't switch on at an edge. Four levels on the low tier (spec 6.5), six elsewhere. */
export const BLOOM = { levels: { min: 4, low: 4, lean: 6, med: 6, high: 6 } satisfies Record<Tier, number>, threshold: 1, knee: 0.5, strength: 0.55, radius: 1 };

/** Each level's size: half the one above, rounded up, from half the screen; never below a pixel. */
export function bloomSizes(width: number, height: number, levels: number): [number, number][] {
  const sizes: [number, number][] = [];
  let [w, h] = [width, height];
  for (let i = 0; i < levels; i++) {
    w = Math.max(1, Math.ceil(w / 2));
    h = Math.max(1, Math.ceil(h / 2));
    sizes.push([w, h]);
  }
  return sizes;
}

/* The 13-tap downsample (Jimenez, "Next generation post processing in Call of Duty: Advanced Warfare"):
   no flicker as the line slides across pixels. The first level also cuts everything below the threshold. */
const DOWN = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uTexel;
  uniform float uThreshold;
  uniform float uKnee;
  varying vec2 vUv;
  // One pixel that catches a light head on is no light of its own: without a limit it flares for a frame.
  vec3 s(vec2 o) { return min(texture2D(tInput, vUv + o * uTexel).rgb, vec3(24.0)); }
  void main() {
    vec3 a = s(vec2(-2.0, 2.0)), b = s(vec2(0.0, 2.0)), c = s(vec2(2.0, 2.0));
    vec3 d = s(vec2(-2.0, 0.0)), e = s(vec2(0.0, 0.0)), f = s(vec2(2.0, 0.0));
    vec3 g = s(vec2(-2.0, -2.0)), h = s(vec2(0.0, -2.0)), i = s(vec2(2.0, -2.0));
    vec3 j = s(vec2(-1.0, 1.0)), k = s(vec2(1.0, 1.0)), l = s(vec2(-1.0, -1.0)), m = s(vec2(1.0, -1.0));
    vec3 col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
    #ifdef PREFILTER
      float br = max(col.r, max(col.g, col.b));
      float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
      soft = soft * soft / (4.0 * uKnee + 1e-5);
      col *= max(soft, br - uThreshold) / max(br, 1e-5);
      col = min(col, vec3(32.0));
    #endif
    gl_FragColor = vec4(col, 1.0);
  }`;

/* A 9-tap tent upsample, added onto the level above. */
const UP = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uTexel;
  uniform float uRadius;
  varying vec2 vUv;
  vec3 s(vec2 o) { return texture2D(tInput, vUv + o * uTexel * uRadius).rgb; }
  void main() {
    vec3 col = s(vec2(0.0)) * 4.0;
    col += (s(vec2(-1.0, 0.0)) + s(vec2(1.0, 0.0)) + s(vec2(0.0, -1.0)) + s(vec2(0.0, 1.0))) * 2.0;
    col += s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0));
    gl_FragColor = vec4(col / 16.0, 1.0);
  }`;

const material = (fragmentShader: string, defines: Record<string, string> = {}) =>
  new ShaderMaterial({
    defines,
    uniforms: { tInput: { value: null }, uTexel: { value: new Vector2() }, uThreshold: { value: BLOOM.threshold }, uKnee: { value: BLOOM.knee }, uRadius: { value: BLOOM.radius } },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

export type Bloom = {
  /** Its materials, to compile them before the first frame. */
  readonly materials: readonly ShaderMaterial[];
  /** Runs the chain on `input` (its size in pixels); the result is `texture`. `draw` renders a material
      into a target, clearing it first unless `add` (then it blends onto what's there). */
  render(input: Texture, inputSize: Vector2, draw: (m: ShaderMaterial, target: WebGLRenderTarget, add?: boolean) => void): void;
  readonly texture: Texture;
  resize(width: number, height: number): void;
  dispose(): void;
};

/** The mip chain on half-float targets: prefilter into the first level, downsample level by level, then
    tent-upsample back up, adding each level onto the one above. */
export function createBloom(levels: number): Bloom {
  const targets = Array.from({ length: levels }, () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }));
  const prefilter = material(DOWN, { PREFILTER: "" });
  const down = material(DOWN);
  const up = material(UP);
  up.blending = AdditiveBlending;
  prefilter.blending = down.blending = NoBlending;

  return {
    materials: [prefilter, down, up],
    get texture() {
      return targets[0].texture;
    },
    render(input, inputSize, draw) {
      prefilter.uniforms.tInput.value = input;
      prefilter.uniforms.uTexel.value.set(1 / inputSize.x, 1 / inputSize.y);
      draw(prefilter, targets[0]);
      for (let i = 1; i < levels; i++) {
        down.uniforms.tInput.value = targets[i - 1].texture;
        down.uniforms.uTexel.value.set(1 / targets[i - 1].width, 1 / targets[i - 1].height);
        draw(down, targets[i]);
      }
      for (let i = levels - 1; i > 0; i--) {
        up.uniforms.tInput.value = targets[i].texture;
        up.uniforms.uTexel.value.set(1 / targets[i].width, 1 / targets[i].height);
        // The level above keeps its downsample: the upsample adds onto it.
        draw(up, targets[i - 1], true);
      }
    },
    resize(width, height) {
      bloomSizes(width, height, levels).forEach(([w, h], i) => targets[i].setSize(w, h));
    },
    dispose() {
      for (const t of targets) t.dispose();
      prefilter.dispose();
      down.dispose();
      up.dispose();
    },
  };
}
