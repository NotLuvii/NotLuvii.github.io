import { BackSide, CatmullRomCurve3, Color, CustomBlending, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, TubeGeometry, Vector3, ZeroFactor } from "three";
import { chapterStart, TOTAL_SPAN } from "../chapters";
import type { Vec3 } from "../keyframes";
import { PATH } from "../path";

/* The way through the car, from one sector to the next: a duct of light lines round the camera's own path, seen only
   from inside it. The camera goes along it, so the lines go by exactly as fast as it does. They lead it out of the car
   and round, until it has the car in front of it again. */

/** How far either side of a chapter's line it reaches, in screens. */
const REACH: [number, number] = [-0.3, 0.62];
/** How bright it is `x` screens past the line, 0–1: it comes as the camera goes in, and goes as the car comes back. */
export const ductAt = (x: number) => smooth(-0.3, -0.12, x) * (1 - smooth(0.36, 0.58, x));
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export type Through = { mesh: Mesh; set(x: number, from: Vec3, to: Vec3): void };

/** The duct over chapter line i. */
export function buildThrough(i: number): Through {
  const [a, b] = REACH;
  const points = Array.from({ length: 37 }, (_, k) => new Vector3(...PATH(chapterStart(i) + (a + ((b - a) * k) / 36) / (TOTAL_SPAN - 1)).pos));
  const material = new ShaderMaterial({
    name: "set:through",
    side: BackSide,
    transparent: true,
    depthWrite: false,
    // Over what little of the car's inside there is.
    depthTest: false,
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms: { uFrom: { value: new Color() }, uTo: { value: new Color() }, uPower: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFar;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFar = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFrom, uTo;
      uniform float uPower;
      varying vec2 vUv;
      varying float vFar;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main() {
        // Lines along it, each its own length, and rings that show how fast it goes by.
        float across = vUv.y * 34.0;
        float lane = floor(across);
        float n = hash(vec2(lane, 3.0));
        float dash = fract(vUv.x * (8.0 + 10.0 * n) + n * 7.0);
        float line = smoothstep(0.5, 0.1, abs(fract(across) - 0.5) / (0.16 + 0.3 * n)) * smoothstep(0.0, 0.1, dash) * (1.0 - smoothstep(0.35 + 0.4 * n, 0.5 + 0.45 * n, dash)) * step(0.35, n);
        // The racing line goes this way too: the one bold line, along the floor of it.
        float bold = smoothstep(0.03, 0.022, abs(vUv.y - 0.75)) * (0.8 + 1.6 * pow(fract(vUv.x * 5.0), 4.0));
        float ring = smoothstep(0.06, 0.0, abs(fract(vUv.x * 14.0) - 0.5)) * 0.35;
        vec3 c = mix(uFrom, uTo, smoothstep(0.24, 0.42, vUv.x));
        float ends = smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x));
        gl_FragColor = vec4(c * (line * (1.0 + 1.6 * n) + ring + bold) * 1.5, uPower * ends * smoothstep(0.12, 0.4, vFar) * (1.0 - smoothstep(1.8, 3.0, vFar)));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new TubeGeometry(new CatmullRomCurve3(points, false, "centripetal"), 140, 0.24, 34, false), material);
  mesh.name = `through:${i}`;
  mesh.renderOrder = 4;
  mesh.visible = false;
  return {
    mesh,
    set(x, from, to) {
      const power = ductAt(x);
      mesh.visible = power > 0;
      if (!mesh.visible) return;
      material.uniforms.uPower.value = power;
      material.uniforms.uFrom.value.setRGB(...from);
      material.uniforms.uTo.value.setRGB(...to);
    },
  };
}
