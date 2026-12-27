import { BufferGeometry, Float32BufferAttribute } from "three";

/** One triangle that covers the screen: cheaper than a quad (no diagonal seam to shade twice). */
export function fullScreenTriangle(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  return g;
}

export const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

/** `farAt(uv)`: how far off what the picture shows there is, in metres. */
export const FAR_AT = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec2 uRange;
  float farAt(vec2 uv) {
    float d = textureLod(tDepth, uv, 0.0).x;
    return (uRange.x * uRange.y) / (uRange.y - d * (uRange.y - uRange.x));
  }`;

/** Narkowicz's ACES fit, linear sRGB to display, the sRGB transfer, and a cheap hash for noise. */
export const COMMON = /* glsl */ `
  vec3 acesFit(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }
  vec3 linearToSrgb(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }
  vec3 srgbToLinear(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  }
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }`;
