import { Color, type MeshBasicMaterial, type MeshStandardMaterial, Vector2 } from "three";

/* The air between the camera and what stands far off, for the materials that are drawn by shaders of our own:
   the same fog the rest of a set stands in, so a set comes out of it and goes back into it whole. */

export const AIR = { uAir: { value: new Vector2(7, 30) }, uAirColor: { value: new Color(0, 0, 0) } };

/** Makes a set's own material go into the haze with distance. three.js would paint it the fog's one flat colour
    instead, and since the haze behind is brighter where light passes through it, the thing would stand there
    as a dark shape until its set went, and then vanish. */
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

/** `veil(d)`: how much of a thing `d` metres off is lost in the haze, 0–1. */
export const VEIL = /* glsl */ `
  uniform vec2 uAir;
  uniform vec3 uAirColor;
  float veil(float d) { return smoothstep(uAir.x, uAir.y, d); }`;
