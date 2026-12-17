import { ShaderMaterial, Vector2, type Texture } from "three";
import { BLOOM } from "./bloom";
import type { FxName } from "./fx";
import { COMMON, FULLSCREEN_VERT } from "./shaders";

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
      uSeed: { value: 0 },
      uResolution: { value: new Vector2(1, 1) },
      uGrain: { value: new Vector2(GRAIN.shadows, GRAIN.highlights) },
      uVignette: { value: new Vector2(VIGNETTE.strength, VIGNETTE.inner) },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform sampler2D tBloom;
      uniform float uBloomStrength;
      uniform float uExposure;
      uniform float uSeed;
      uniform vec2 uResolution;
      uniform vec2 uGrain;
      uniform vec2 uVignette;
      varying vec2 vUv;
      ${COMMON}
      void main() {
        vec3 c = texture2D(tScene, vUv).rgb;
        #ifdef FX_BLOOM
          c += texture2D(tBloom, vUv).rgb * uBloomStrength;
        #endif
        c *= exp2(uExposure);
        #ifdef FX_VIGNETTE
          // In light, before tone mapping, like a lens's own falloff.
          float d = length((vUv - 0.5) * 2.0);
          c *= 1.0 - uVignette.x * smoothstep(uVignette.y, ${CORNER.toFixed(8)}, d);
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
