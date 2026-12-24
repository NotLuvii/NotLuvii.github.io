import { Color, type MeshBasicMaterial, type MeshStandardMaterial, Vector2 } from "three";

/* The air between the camera and what stands far off, for the materials that are drawn by shaders of our own:
   the same fog the rest of a set stands in, so a set comes out of it and goes back into it whole. */

export const AIR = { uAir: { value: new Vector2(7, 30) }, uAirColor: { value: new Color(0, 0, 0) } };

/** Makes a set's own material go into the dark with distance, by letting what is behind it through. three.js would
    paint it the fog's flat black instead, over the lines of light that pass behind it. */
export function dissolve<M extends MeshBasicMaterial | MeshStandardMaterial>(material: M): M {
  material.transparent = true;
  // Else three.js draws a two-sided one twice, back and front, now that it is see-through.
  material.forceSinglePass = true;
  material.onBeforeCompile = thin;
  return material;
}
/** One function for all of them, so they share their shaders. */
const thin: MeshStandardMaterial["onBeforeCompile"] = (s) => {
  s.fragmentShader = s.fragmentShader.replace("#include <fog_fragment>", "gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);");
};

/** `veil(d)`: how much of a thing `d` metres off is lost in the dark, 0–1. */
export const VEIL = /* glsl */ `
  uniform vec2 uAir;
  uniform vec3 uAirColor;
  float veil(float d) { return smoothstep(uAir.x, uAir.y, d); }`;

/** The lights leave the words their place: how much of the picture's left, and of its foot, they give up (`uKeep`, 0–1),
    where `at` is the point's clip position. */
export const KEEP = /* glsl */ `
  uniform vec2 uKeep;
  float keep(vec4 at) {
    vec2 seen = at.xy / at.w * 0.5 + 0.5;
    return (1.0 - uKeep.x * (1.0 - smoothstep(0.30, 0.46, seen.x))) * (1.0 - uKeep.y * (1.0 - smoothstep(0.34, 0.5, seen.y)));
  }`;
