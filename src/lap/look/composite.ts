import { ShaderMaterial, type Texture, Vector2, Vector3, Vector4 } from "three";
import { BLOOM } from "./bloom";
import type { FxName } from "./fx";
import { HAZE, HAZE_GLSL, PLUMES } from "./haze";
import { COMMON } from "./shaders";
import { LIQUID_GLSL } from "./liquid";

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
export const CA = { px: 1.2, warpGain: 9, flash: 0.6, zoom: 0.07, tint: 0.12, rush: 0.1 };

/** The lens's slow drift, in UV: the image breathes by about 1.7 px at 1440 wide, never still, never
    noticed (the reference's "slow wobble of the UVs"). Part of the lens, so it goes with the CA. */
export const LENS_DRIFT = 0.0012;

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
      uRush: { value: 0 },
      tLiquid: { value: null as Texture | null },
      uCell: { value: new Vector2(1, 1) },
      uHue: { value: new Vector3(1, 1, 1) },
      uLiquid: { value: 0 },
      tLeaves: { value: null as Texture | null },
      uLeaves: { value: 0 },
      uCover: { value: new Vector4(0, 0, 0, 0) },
      uFlash: { value: new Vector3(1, 1, 1) },
      uHazeFrom: { value: Array.from({ length: PLUMES }, () => new Vector4()) },
      uHazeTo: { value: Array.from({ length: PLUMES }, () => new Vector4()) },
      uHaze: { value: Array.from({ length: PLUMES }, () => 0) },
      tDepth: { value: null as Texture | null },
      uRange: { value: new Vector2(0.1, 1000) },
      uVignette: { value: new Vector2(VIGNETTE.strength, VIGNETTE.inner) },
    },
    vertexShader: COMPOSITE_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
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
      uniform float uRush;
      uniform float uLiquid;
      uniform vec4 uCover;
      uniform sampler2D tLeaves;
      uniform float uLeaves;
      uniform vec3 uFlash;
      uniform vec2 uVignette;
      varying vec2 vUv;
      ${COMMON}
      #ifdef FX_LIQUID
        ${LIQUID_GLSL}
      #endif
      #ifdef FX_HAZE
        uniform float uTime;
        ${HAZE_GLSL}
      #endif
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
        vec2 from = vUv;
        #ifdef FX_LIQUID
          // The liquid stands on the glass: what is behind it is seen through a lens, its colours a little apart.
          vec3 skin = vec3(0.0);
          float wet = 0.0;
          if (uLiquid > 0.0) {
            skin = skinAt(gl_FragCoord.xy / uResolution);
            wet = smoothstep(0.02, 0.2, skin.z);
            vec2 lean = skin.xy * wet;
            from -= lean * 0.2;
            off += lean * 0.012;
          }
        #endif
        #ifdef FX_HAZE
          vec3 hot = hazeAt(from, uResolution.x / uResolution.y, uTime);
          from += hot.xy;
        #endif
        vec3 c = vec3(0.0);
        #ifdef FX_WARP
          float taps = uWarp + abs(uRush) > 0.001 ? 8.0 : 1.0;
        #else
          float taps = 1.0;
        #endif
        // Each pixel between its neighbours' steps, or a swing would leave eight ghosts.
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uSeed * 5.588, vec2(0.06711056, 0.00583715))));
        for (int i = 0; i < 8; i++) {
          if (float(i) >= taps) break;
          vec2 uv = from - d * (float(i) / 7.0) * uWarp * ${CA.zoom.toFixed(3)};
          // A swing smears the picture along its way.
          uv.x += ((float(i) + jitter) / 8.0 - 0.5) * uRush * ${CA.rush.toFixed(3)};
          c += vec3(texture2D(tScene, uv + off).r, texture2D(tScene, uv).g, texture2D(tScene, uv - off).b);
        }
        c = min(c / taps, vec3(1000.0));
        // What the lens adds: bloom and streaks, brighter where the dirt on the glass catches them.
        vec3 lens = vec3(0.0);
        #ifdef FX_BLOOM
          lens += vec3(texture2D(tBloom, from + off).r, texture2D(tBloom, from).g, texture2D(tBloom, from - off).b) * uBloomStrength;
        #endif
        #ifdef FX_STREAKS
          lens += vec3(texture2D(tStreaks, from + off).r, texture2D(tStreaks, from).g, texture2D(tStreaks, from - off).b)
            * uStreaks * vec3(${LENS.tint.map((v) => v.toFixed(2)).join(", ")});
        #endif
        #ifdef FX_DIRT
          // Square specks on any screen: the dirt covers the frame's longer side.
          vec2 aspect = uResolution / max(uResolution.x, uResolution.y);
          lens *= 1.0 + uDirt * ${LENS.dirt.toFixed(2)} * texture2D(tDirt, (vUv - 0.5) * aspect + 0.5).r;
        #endif
        c += lens;
        #ifdef FX_HAZE
          c += hot.z * vec3(1.0, 0.42, 0.16) * ${HAZE.glow.toFixed(3)};
        #endif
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
        #ifdef FX_VIGNETTE
          // In light, before tone mapping, like a lens's own falloff.
          c *= 1.0 - uVignette.x * smoothstep(uVignette.y, ${CORNER.toFixed(8)}, length(d) * 2.0);
        #endif
        #ifdef FX_TONE
          c = acesFit(c);
        #else
          c = clamp(c, 0.0, 1.0);
        #endif
        // Under the startup screen, and once the finish has gone to black, there is only the liquid to see.
        c = mix(c, uCover.rgb, uCover.a);
        // The pages of words, where the picture has them: through the same glass, a little less bent, and their
        // colours apart in the warp. Laid over it as the browser would, in its own colours.
        if (uLeaves > 0.0) {
          vec2 at = gl_FragCoord.xy / uResolution;
          #ifdef FX_LIQUID
            at -= skin.xy * wet * 0.05;
          #endif
          vec2 apart = d * (0.012 * uWarp);
          #ifdef FX_LIQUID
            apart += skin.xy * wet * 0.006;
          #endif
          vec4 page = texture2D(tLeaves, at);
          if (dot(apart, apart) > 1e-9) {
            vec4 red = texture2D(tLeaves, at + apart), blue = texture2D(tLeaves, at - apart);
            page = vec4(red.r, page.g, blue.b, (red.a + page.a + blue.a) / 3.0);
          }
          vec3 under = linearToSrgb(clamp(c, 0.0, 1.0));
          c = srgbToLinear(clamp(under * (1.0 - page.a) + page.rgb, 0.0, 1.0));
        }
        #ifdef FX_LIQUID
          if (wet > 0.0) {
            vec3 n = normalize(vec3(-skin.xy * 7.0, 1.0));
            // Deep in the middle, a thin bright line where its skin turns down at the edge.
            float rim = wet * pow(1.0 - n.z, 1.5);
            // It takes light out of what is bright behind it, and has a little of its own on black.
            c *= mix(vec3(1.0), 0.2 + 0.8 * uHue, wet * (0.45 + 0.5 * rim));
            c += uHue * (wet * 0.035 + 1.9 * rim) * (1.0 - 0.9 * dot(c, vec3(0.333)));
            // Two lamps in it: a long one above, and a soft one from below.
            float lamp = pow(max(dot(n, normalize(vec3(-0.5, 0.75, 0.62))), 0.0), 46.0);
            float low = pow(max(dot(n, normalize(vec3(0.6, -0.6, 0.55))), 0.0), 18.0);
            c += wet * (lamp * vec3(0.95) + low * 0.28 * uHue);
          }
        #endif
        c = linearToSrgb(clamp(c, 0.0, 1.0));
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
