import { Color, Vector2 } from "three";

/* The air between the camera and what stands far off, for the materials that are drawn by shaders of our own:
   the same fog the rest of a set stands in, so a set comes out of it and goes back into it whole. */

export const AIR = { uAir: { value: new Vector2(7, 30) }, uAirColor: { value: new Color(0, 0, 0) } };

/** `veil(d)`: how much of a thing `d` metres off is lost in the haze, 0–1. */
export const VEIL = /* glsl */ `
  uniform vec2 uAir;
  uniform vec3 uAirColor;
  float veil(float d) { return smoothstep(uAir.x, uAir.y, d); }`;
