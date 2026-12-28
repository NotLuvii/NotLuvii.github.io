import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from "three";
import type { Vec3 } from "../keyframes";

/* The paddock's room: white all round, without corners, floor or horizon. The one set that isn't on black. */

/** Its white, for what stands far off in it to go into. */
export const ROOM: Vec3 = [1, 0.995, 0.975];

/** `white`: how much of it there is, 0–1, over all of the picture. `up`: how far it has come up from below as the car
    falls into it. `light`: how much light is on meanwhile. */
export type Room = { mesh: Mesh; set(o: { white: number; up: number; light: number; camera: Vec3 }): void };

export function buildRoom(): Room {
  const material = new ShaderMaterial({
    name: "set:room",
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uRoom: { value: new Color(...ROOM) }, uWhite: { value: 0 }, uUp: { value: 1 }, uLight: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uRoom;
      uniform float uWhite, uUp, uLight;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        // Lit from above, and a little softer below, so that it is a space and not a sheet of paper.
        vec3 c = uRoom * mix(0.88, 1.06, smoothstep(-0.7, 0.7, d.y));
        float edge = mix(-1.5, 1.6, uUp);
        c *= uWhite * (1.0 - smoothstep(edge - 0.45, edge + 0.45, d.y));
        gl_FragColor = vec4(c * uLight, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(60, 24, 16), material);
  mesh.name = "room";
  mesh.frustumCulled = false;
  // After everything solid, so none of it is worked out behind the car.
  mesh.renderOrder = 1;
  const u = material.uniforms;
  return {
    mesh,
    set({ white, up, light, camera }) {
      mesh.visible = white > 0 && up > 0;
      mesh.position.set(...camera);
      u.uWhite.value = white;
      u.uUp.value = up;
      u.uLight.value = light;
    },
  };
}
