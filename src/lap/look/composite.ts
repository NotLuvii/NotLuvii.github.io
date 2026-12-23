import { ShaderMaterial, type Texture, Vector2, Vector3 } from "three";
import { BLOOM } from "./bloom";
import type { FxName } from "./fx";
import { COMMON } from "./shaders";
import { CAR_ALPHA } from "../set/car";

/** Film grain, in display space: its amplitude in the shadows and in the highlights. Fine enough that two
    frames at the same pose differ by more than 3 levels in under 40% of pixels. It changes only on frames
    that are drawn anyway (seeded by the frame count), so nothing crawls at rest. */
export const GRAIN = { shadows: 0.02, highlights: 0.008 };

/** A smooth elliptical vignette (the frame's own shape): untouched inside `inner` (in half-frames from
    the centre), darkening by `strength` at the very corners. */
export const VIGNETTE = { strength: 0.35, inner: 0.8 };
const CORNER = Math.SQRT2;

/** The vignette's factor at a point of the frame (0–1 each way): the shader's formula. */
export function vignetteAt(u: number, v: number): number {
  const d = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
  const x = Math.min(1, Math.max(0, (d - VIGNETTE.inner) / (CORNER - VIGNETTE.inner)));
  return 1 - VIGNETTE.strength * x * x * (3 - 2 * x);
}

/** The chromatic aberration: red and blue split by `px` at the corners of a 1080-pixel-tall frame (in
    proportion on others), nothing at the middle; the warp opens it up to `warpGain` times wider, with
    an 8-tap radial blur, an exposure flash of up to `flash` EV, and a wash of up to `tint` of the
    chapter's lamp colour. */
export const CA = { px: 1.2, warpGain: 9, flash: 0.6, zoom: 0.07, tint: 0.12 };

/** The lens's slow drift, in UV: the image breathes by about 1.7 px at 1440 wide, never still, never
    noticed (the reference's "slow wobble of the UVs"). Part of the lens, so it goes with the CA. */
export const LENS_DRIFT = 0.0012;

/* Between two chapters: light trails rush out from the middle of the frame, thicken until nothing else is
   seen, and thin out again over the next set, turning from one chapter's hue to the other's from the middle
   outwards. How far it has run follows the scroll. */
const TUNNEL = /* glsl */ `
  float trailNoise(float a, float cells, float z, float seed) {
    float id = floor(a * cells);
    float h = hash12(vec2(id, seed));
    float across = abs(fract(a * cells) - 0.5) * 2.0;
    float line = 1.0 - smoothstep(0.15 + 0.5 * h, 1.0, across);
    float run = fract(z * (0.35 + 0.65 * h) + h * 7.0);
    return line * smoothstep(0.0, 0.5, run) * (1.0 - smoothstep(0.55, 1.0, run)) * step(0.25, h);
  }
  vec3 tunnel(vec3 c) {
    if (uFlood <= 0.0) return c;
    vec2 q = (vUv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
    float r = length(q) + 1e-4;
    float a = atan(q.y, q.x) / 6.28318 + 0.5;
    float z = 0.22 / r + uTravel;
    float fine = trailNoise(a, 180.0, z, 1.0) * 0.8 + trailNoise(a + 0.31, 90.0, z * 0.8, 5.0);
    float wide = trailNoise(a, 34.0, z * 0.6, 9.0);
    // Down the middle they are too fine to draw: they melt into the light there.
    float trails = (fine + wide * 0.7) * smoothstep(0.03, 0.2, r);
    vec3 hue = mix(uFrom, uTo, smoothstep(-0.25, 0.25, uTurn * 1.5 - 0.25 - r * 0.6));
    // Darker towards the edge of the frame and brightest down the middle, where the light comes from.
    float deep = exp(-r * 2.2);
    vec3 light = hue * (0.12 + 0.42 * deep + trails * (0.42 + 0.7 * r)) + vec3(dot(hue, vec3(0.333))) * deep * deep * 0.5;
    // The trails come first, from the edges in; then the light between them closes.
    float cover = smoothstep(0.35, 1.0, uFlood);
    float lines = clamp(trails * smoothstep(0.0, 0.5, uFlood) * smoothstep(0.75 - uFlood * 1.2, 0.95 - uFlood * 0.9, r), 0.0, 1.0);
    // It all passes behind the car, whose pixels say so in the scene's alpha; a little of it wraps its edges.
    float car = clamp((texture2D(tCar, vUv).a - 2.0) / ${(CAR_ALPHA - 2).toFixed(1)}, 0.0, 1.0);
    return mix(c, light, max(cover, lines) * (1.0 - 0.94 * car));
  }`;

const COMPOSITE_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    #ifdef FX_CA
      vUv += ${LENS_DRIFT.toFixed(4)} * vec2(sin(uTime * 0.37 + vUv.y * 2.1), cos(uTime * 0.29 + vUv.x * 1.7));
    #endif
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

/** The streaks' strength and cool-white tint, and how much the lens dirt brightens the bloom and streaks
    where it lies. */
export const LENS = { streaks: 0.5, tint: [0.72, 0.86, 1] as const, dirt: 2.2 };

/** The split per unit of distance from the frame's middle (in uv), for a frame `width` × `height`. */
export const caScale = (width: number, height: number) => (CA.px * (height / 1080)) / (0.5 * Math.hypot(width, height));

/** The last pass, to the screen: exposure, tone mapping (or a plain clamp without "tone"), the sRGB
    transfer, and a triangular dither of ±1/255 so the night's gradients don't band (spec 6.4). Each
    later pass adds its term behind a #define named after it. */
export function createComposite(passes: readonly FxName[]): ShaderMaterial {
  const defines: Record<string, string> = {};
  for (const p of passes) defines[`FX_${p.toUpperCase()}`] = "";
  return new ShaderMaterial({
    name: "look:composite",
    defines,
    uniforms: {
      tScene: { value: null as Texture | null },
      tCar: { value: null as Texture | null },
      tBloom: { value: null as Texture | null },
      uBloomStrength: { value: BLOOM.strength },
      uExposure: { value: 0 },
      uContrast: { value: 1 },
      uSaturation: { value: 1 },
      uLift: { value: new Vector3(0, 0, 0) },
      uGain: { value: new Vector3(1, 1, 1) },
      uTint: { value: new Vector3(1, 1, 1) },
      uSeed: { value: 0 },
      uTime: { value: 0 },
      uResolution: { value: new Vector2(1, 1) },
      uGrain: { value: new Vector2(GRAIN.shadows, GRAIN.highlights) },
      uCA: { value: 0 },
      tStreaks: { value: null as Texture | null },
      uStreaks: { value: 0 },
      tDirt: { value: null as Texture | null },
      uDirt: { value: 0 },
      uWarp: { value: 0 },
      uFlash: { value: new Vector3(1, 1, 1) },
      uFlood: { value: 0 },
      uTurn: { value: 0 },
      uFrom: { value: new Vector3() },
      uTo: { value: new Vector3() },
      uTravel: { value: 0 },
      uVignette: { value: new Vector2(VIGNETTE.strength, VIGNETTE.inner) },
    },
    vertexShader: COMPOSITE_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform sampler2D tCar;
      uniform sampler2D tBloom;
      uniform float uBloomStrength;
      uniform float uExposure;
      uniform float uContrast;
      uniform float uSaturation;
      uniform vec3 uLift;
      uniform vec3 uGain;
      uniform vec3 uTint;
      uniform float uSeed;
      uniform vec2 uResolution;
      uniform vec2 uGrain;
      uniform float uCA;
      uniform sampler2D tStreaks;
      uniform float uStreaks;
      uniform sampler2D tDirt;
      uniform float uDirt;
      uniform float uWarp;
      uniform vec3 uFlash;
      uniform vec2 uVignette;
      uniform float uFlood, uTurn, uTravel, uTime;
      uniform vec3 uFrom, uTo;
      varying vec2 vUv;
      ${COMMON}
      ${TUNNEL}
      void main() {
        // The chromatic split: red out, blue in, along the line from the middle. The warp widens it and
        // blurs the frame towards the middle.
        vec2 d = vUv - 0.5;
        float split = 0.0;
        #ifdef FX_CA
          split += 1.0;
        #endif
        #ifdef FX_WARP
          split += uWarp * ${CA.warpGain.toFixed(1)};
        #endif
        vec2 off = d * uCA * split;
        vec3 c = vec3(0.0);
        #ifdef FX_WARP
          float taps = uWarp > 0.001 ? 8.0 : 1.0;
        #else
          float taps = 1.0;
        #endif
        for (int i = 0; i < 8; i++) {
          if (float(i) >= taps) break;
          vec2 uv = vUv - d * (float(i) / 7.0) * uWarp * ${CA.zoom.toFixed(3)};
          c += vec3(texture2D(tScene, uv + off).r, texture2D(tScene, uv).g, texture2D(tScene, uv - off).b);
        }
        c /= taps;
        // What the lens adds: bloom and streaks, brighter where the dirt on the glass catches them.
        vec3 lens = vec3(0.0);
        #ifdef FX_BLOOM
          lens += vec3(texture2D(tBloom, vUv + off).r, texture2D(tBloom, vUv).g, texture2D(tBloom, vUv - off).b) * uBloomStrength;
        #endif
        #ifdef FX_STREAKS
          lens += vec3(texture2D(tStreaks, vUv + off).r, texture2D(tStreaks, vUv).g, texture2D(tStreaks, vUv - off).b)
            * uStreaks * vec3(${LENS.tint.map((v) => v.toFixed(2)).join(", ")});
        #endif
        #ifdef FX_DIRT
          // Square specks on any screen: the dirt covers the frame's longer side.
          vec2 aspect = uResolution / max(uResolution.x, uResolution.y);
          lens *= 1.0 + uDirt * ${LENS.dirt.toFixed(2)} * texture2D(tDirt, (vUv - 0.5) * aspect + 0.5).r;
        #endif
        c += lens;
        c *= exp2(uExposure);
        #ifdef FX_WARP
          c *= exp2(uWarp * ${CA.flash.toFixed(2)});
          // At its height the flash washes toward the floodlights' colour, either side of the line.
          c += uFlash * (uWarp * uWarp * ${CA.tint.toFixed(2)});
        #endif
        #ifdef FX_TONE
          // The chapter's grade, in light: gain and tint, lift, contrast about mid-grey, then saturation.
          c = c * uGain * uTint + uLift;
          c = 0.18 * pow(max(c, 0.0) / 0.18, vec3(uContrast));
          c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uSaturation);
        #endif
        c = tunnel(c);
        #ifdef FX_VIGNETTE
          // In light, before tone mapping, like a lens's own falloff.
          c *= 1.0 - uVignette.x * smoothstep(uVignette.y, ${CORNER.toFixed(8)}, length(d) * 2.0);
        #endif
        #ifdef FX_TONE
          c = acesFit(c);
        #else
          c = clamp(c, 0.0, 1.0);
        #endif
        c = linearToSrgb(c);
        #ifdef FX_GRAIN
          // Triangular noise, a new pattern each drawn frame; stronger in the shadows, as on film.
          vec2 g = gl_FragCoord.xy + vec2(uSeed * 7.31, uSeed * 3.17);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c += (hash12(g + 0.5) + hash12(g + 57.3) - 1.0) * mix(uGrain.x, uGrain.y, smoothstep(0.0, 0.6, l));
        #endif
        // Triangular dither, ±1/255, after the transfer: where the 8-bit screen would band.
        vec2 p = gl_FragCoord.xy + uSeed * 17.0;
        c += (hash12(p) + hash12(p + 31.7) - 1.0) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}
