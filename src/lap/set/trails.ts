import { CatmullRomCurve3, Color, CustomBlending, DoubleSide, Group, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, TubeGeometry, Vector3, ZeroFactor } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "../keyframes";
import { AIR, VEIL } from "./air";

/* The lap's motif: the trails a long exposure draws from a passing car's lights. A bundle of thin lines
   sweeps through each set along its own curve, drawn on as the visitor scrolls. */

export type Trails = { group: Group; set(o: { color: Vec3; head: number; time: number; power: number }): void };

/** How the lines of a bundle sit about its curve: across, up, and how thick each is, in metres. */
const LINES: [number, number, number][] = [
  [0, 0, 0.022], [0.16, 0.03, 0.012], [-0.14, 0.05, 0.009], [0.31, -0.02, 0.006], [-0.3, 0.01, 0.014], [0.05, 0.14, 0.005],
];

export function buildTrails(points: Vec3[], spread = 1): Trails {
  const base = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), false, "centripetal");
  const material = new ShaderMaterial({
    name: "set:trails",
    transparent: true,
    depthWrite: false,
    // Added to the picture, but not to its alpha.
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    side: DoubleSide,
    uniforms: { ...AIR, uColor: { value: new Color() }, uHead: { value: 1 }, uTime: { value: 0 }, uPower: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFace;
      varying float vFar;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        vFar = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uHead, uTime, uPower;
      varying vec2 vUv;
      varying float vFace;
      varying float vFar;
      ${VEIL}
      void main() {
        float along = vUv.x;
        // A tube's edge, sampled just outside itself, can go below 0.
        float face = clamp(vFace, 0.0, 1.0);
        float on = 1.0 - smoothstep(uHead - 0.02, uHead + 0.002, along);
        float ends = smoothstep(0.0, 0.08, along) * (1.0 - smoothstep(0.94, 1.0, along));
        // The lamp's flicker, frozen along the line, creeping.
        float pulse = 0.75 + 0.25 * sin(along * 90.0 - uTime * 2.2) * sin(along * 37.0 + uTime * 0.9);
        float tip = exp(-abs(uHead - along) * 26.0) * step(uHead, 0.999);
        float body = pow(face, 1.4);
        vec3 c = mix(uColor, vec3(dot(uColor, vec3(0.6))) + uColor, pow(face, 5.0) * 0.55);
        gl_FragColor = vec4(c * body * (pulse + tip * 3.0) * uPower, on * ends * (1.0 - veil(vFar)));
        #include <colorspace_fragment>
      }`,
  });
  const group = new Group();
  group.name = "trails";
  const flat = new Vector3(0, 1, 0);
  const lines = LINES.map(([across, up, thick], n) => {
    const pts = base.getSpacedPoints(24).map((p, i, all) => {
      const dir = all[Math.min(i + 1, all.length - 1)].clone().sub(all[Math.max(i - 1, 0)]).normalize();
      const side = new Vector3().crossVectors(dir, flat).normalize();
      const sway = Math.sin(i * 0.55 + n * 2.1) * 0.05;
      return p.clone().addScaledVector(side, (across + sway) * spread).addScaledVector(flat, Math.max(up * spread, thick - p.y));
    });
    return new TubeGeometry(new CatmullRomCurve3(pts, false, "centripetal"), 140, thick * spread, 6, false);
  });
  const bundle = new Mesh(mergeGeometries(lines), material);
  // Over what stands on the set, as light is.
  bundle.renderOrder = 2;
  bundle.frustumCulled = false;
  group.add(bundle);
  const u = material.uniforms;
  return {
    group,
    set({ color, head, time, power }) {
      u.uColor.value.setRGB(...color);
      u.uHead.value = head;
      u.uTime.value = time;
      u.uPower.value = power;
    },
  };
}
