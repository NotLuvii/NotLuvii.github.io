import { BufferAttribute, BufferGeometry, Color, CustomBlending, OneFactor, Points, ShaderMaterial, SrcAlphaFactor, Vector3, ZeroFactor } from "three";
import type { Vec3 } from "../keyframes";

/* What floats in the light: dust close to the lens, sparks or drizzle further off. A box of points travels
   with the camera and wraps round, so there is always some near, and never any far away. */

const BOX = 9;

/** The same scatter every time: a small generator of its own, so two visits (and two tests) match. */
function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export type Dust = { points: Points; set(o: { color: Vec3; amount: number; fall: number; time: number; camera: Vec3; height: number; run: number; wind: number }): void };

export function buildDust(count: number): Dust {
  const next = random(7);
  const at = new Float32Array(count * 3);
  const kind = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    at.set([next() * BOX, next() * BOX, next() * BOX], i * 3);
    kind[i] = next();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(at, 3));
  geometry.setAttribute("kind", new BufferAttribute(kind, 1));
  const material = new ShaderMaterial({
    name: "set:dust",
    transparent: true,
    depthWrite: false,
    // Added to the picture, but not to its alpha.
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms: { uColor: { value: new Color() }, uAmount: { value: 0.5 }, uFall: { value: 0 }, uRun: { value: 0 }, uWind: { value: 0 }, uTime: { value: 0 }, uEye: { value: new Vector3() }, uHeight: { value: 900 } },
    vertexShader: /* glsl */ `
      attribute float kind;
      uniform float uTime, uFall, uHeight, uRun, uWind;
      uniform vec3 uEye;
      varying float vLight;
      varying float vSoft;
      void main() {
        vec3 p = position;
        // It hangs over the road, which runs under the car, in the air that goes back along it.
        p.z -= uRun + uWind * uTime * (0.5 + kind);
        p.y -= uFall * uTime * (0.6 + kind * 0.8);
        p += vec3(sin(uTime * 0.21 + kind * 40.0), sin(uTime * 0.17 + kind * 71.0), cos(uTime * 0.19 + kind * 23.0)) * 0.25;
        p = mod(p - uEye + ${(BOX / 2).toFixed(1)}, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + uEye;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = max(-mv.z, 0.01);
        float size = mix(0.004, 0.014, kind * kind * kind);
        // Out of focus near the lens: bigger and thinner.
        float blur = clamp(0.5 / d, 0.0, 1.2) * 0.022;
        gl_PointSize = clamp((size + blur) * projectionMatrix[1][1] * uHeight * 0.5 / d, 1.0, 70.0);
        vSoft = blur / (size + blur);
        vLight = smoothstep(0.12, 0.5, d) * (1.0 - smoothstep(3.2, 4.5, d)) * mix(1.0, 0.16, vSoft) * (0.4 + 0.6 * fract(kind * 13.7)) * step(0.02, p.y);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAmount;
      varying float vLight;
      varying float vSoft;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float disc = 1.0 - smoothstep(0.8, 1.0, r);
        float spot = exp(-r * r * 4.0);
        gl_FragColor = vec4(uColor * mix(spot, disc * (0.75 + 0.5 * r * r), vSoft), vLight * uAmount);
        #include <colorspace_fragment>
      }`,
  });
  const points = new Points(geometry, material);
  points.name = "dust";
  points.frustumCulled = false;
  points.renderOrder = 3;
  const u = material.uniforms;
  return {
    points,
    set(o) {
      u.uColor.value.setRGB(...o.color);
      u.uAmount.value = o.amount;
      u.uFall.value = o.fall;
      u.uRun.value = o.run % BOX;
      u.uTime.value = o.time;
      u.uWind.value = o.wind;
      u.uEye.value.set(...o.camera);
      u.uHeight.value = o.height;
    },
  };
}
