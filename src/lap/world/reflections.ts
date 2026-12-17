import { Color, Vector3 } from "three";
import type { Vec3 } from "../keyframes";

/* What the wet track reflects: the floodlights nearest the camera. The world keeps these uniforms up to
   date as the camera moves and the mood changes; the surfaces chunk (surfaces.ts), once loaded, reads
   them in the road's shader. They live here, not there, so the first frame's code doesn't carry the
   texture loaders. */

/** How many floodlights the track reflects at once: the nearest. */
export const GLINT_LAMPS = 6;

/** The floodlight heads' height above their towers' feet, in metres (dressing.ts's lamp box). */
export const HEAD_HEIGHT = 16.4;

export type SurfaceUniforms = {
  uLamps: { value: Vector3[] };
  uLampColor: { value: Color };
  uWet: { value: number };
};

export const surfaceUniforms = (): SurfaceUniforms => ({
  uLamps: { value: Array.from({ length: GLINT_LAMPS }, () => new Vector3(0, -1e4, 0)) },
  uLampColor: { value: new Color(1, 1, 1) },
  uWet: { value: 0 },
});

/** Puts the GLINT_LAMPS heads nearest the camera into `into`, nearest first. */
export function nearestHeads(heads: readonly Vec3[], camera: Vec3, into: Vector3[]): void {
  const d = heads.map((h, i) => ({ i, d: (h[0] - camera[0]) ** 2 + (h[1] - camera[1]) ** 2 + (h[2] - camera[2]) ** 2 }));
  d.sort((a, b) => a.d - b.d);
  into.forEach((v, k) => (d[k] ? v.set(...heads[d[k].i]) : v.set(0, -1e4, 0)));
}
