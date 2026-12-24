import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial } from "three";
import type { Vec3 } from "../keyframes";
import { AIR, VEIL } from "./air";

/* What the car throws up as it lands: spray off the wet road. Each drop
   leaves a tyre at its own speed and falls back under its own weight, so where it is only depends on how long
   ago the car touched down. */

/** Where the tyres meet the road, in metres from the car's middle. */
const TYRES: [number, number][] = [[0.72, 1.5], [-0.72, 1.5], [0.72, -1.55], [-0.72, -1.55]];

/** The same scatter every time, as the dust's. */
function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export type Spray = { points: Points; set(o: { since: number; color: Vec3; height: number }): void };

export function buildSpray(count: number): Spray {
  const next = random(41);
  const from = new Float32Array(count * 3);
  const speed = new Float32Array(count * 3);
  const kind = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [x, z] = TYRES[i % 4];
    const turn = next() * Math.PI * 2;
    const out = 1.2 + 3.6 * next() ** 1.5;
    from.set([x + 0.16 * Math.cos(turn), 0.03, z + 0.2 * Math.sin(turn)], i * 3);
    // Outwards from the tyre, and away from the car more than under it.
    speed.set([Math.cos(turn) * out + Math.sign(x) * 1.1, 0.7 + 3.1 * next() ** 1.7, Math.sin(turn) * out], i * 3);
    kind[i] = next();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(from, 3));
  geometry.setAttribute("speed", new BufferAttribute(speed, 3));
  geometry.setAttribute("kind", new BufferAttribute(kind, 1));
  const material = new ShaderMaterial({
    name: "set:spray",
    transparent: true,
    depthWrite: false,
    uniforms: { ...AIR, uColor: { value: new Color() }, uSince: { value: 0 }, uHeight: { value: 900 } },
    vertexShader: /* glsl */ `
      attribute vec3 speed;
      attribute float kind;
      uniform float uSince, uHeight;
      varying float vLight;
      varying float vFar;
      void main() {
        const float slow = 1.4;
        float gone = (1.0 - exp(-slow * uSince)) / slow;
        vec3 p = position + speed * gone;
        p.y -= 4.9 * uSince * uSince;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = max(-mv.z, 0.05);
        float size = mix(0.008, 0.03, kind * kind);
        gl_PointSize = clamp(size * projectionMatrix[1][1] * uHeight * 0.5 / d, 1.0, 160.0);
        float life = 0.55 + 0.5 * kind;
        vLight = smoothstep(0.0, 0.03, uSince) * (1.0 - smoothstep(0.35 * life, life, uSince)) * step(0.0, p.y) * smoothstep(0.2, 0.9, d);
        vLight *= 0.85;
        vFar = d;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vLight;
      varying float vFar;
      ${VEIL}
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(uColor, vLight * exp(-r * r * 3.0) * (1.0 - smoothstep(0.8, 1.0, r)) * (1.0 - veil(vFar)));
        #include <colorspace_fragment>
      }`,
  });
  const points = new Points(geometry, material);
  points.name = "spray";
  points.frustumCulled = false;
  points.renderOrder = 3;
  points.visible = false;
  const u = material.uniforms;
  return {
    points,
    set(o) {
      points.visible = !Number.isNaN(o.since);
      if (!points.visible) return;
      u.uSince.value = o.since;
      u.uColor.value.setRGB(...o.color);
      u.uHeight.value = o.height;
    },
  };
}
