import { ShaderMaterial, Vector2, type Texture } from "three";
import { BLOOM } from "./bloom";
import type { FxName } from "./fx";
import { COMMON, FULLSCREEN_VERT } from "./shaders";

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
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform sampler2D tBloom;
      uniform float uBloomStrength;
      uniform float uExposure;
      uniform float uSeed;
      uniform vec2 uResolution;
      varying vec2 vUv;
      ${COMMON}
      void main() {
        vec3 c = texture2D(tScene, vUv).rgb;
        #ifdef FX_BLOOM
          c += texture2D(tBloom, vUv).rgb * uBloomStrength;
        #endif
        c *= exp2(uExposure);
        #ifdef FX_TONE
          c = acesFit(c);
        #else
          c = clamp(c, 0.0, 1.0);
        #endif
        c = linearToSrgb(c);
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
