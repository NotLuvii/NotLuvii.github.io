import { CustomBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, PlaneGeometry, ShaderMaterial, SrcAlphaFactor, ZeroFactor } from "three";
import { rng } from "../random";
import { AIR, VEIL } from "./air";

/* The sparks a car throws up behind it as its skid block hits the road, down from its leap. Each is struck a moment after
   the last while the block still scrapes, flies back as the road goes, bounces and dies: where it is only depends on
   how long ago the car touched down. */

/** For how long the block scrapes, and how long the last spark lives after that, in seconds. */
const SCRAPES = 0.6;
const LIVES = 0.95;
export const SPARKS_LAST = SCRAPES + LIVES;

export type Sparks = { mesh: Mesh; set(since: number): void };

export function buildSparks(count: number): Sparks {
  const next = rng(77);
  const from = new Float32Array(count * 3);
  const speed = new Float32Array(count * 3);
  const kind = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    from.set([(next() - 0.5) * 0.62, 0.03, next() < 0.7 ? -1.2 - 0.5 * next() : 0.9 + 0.5 * next()], i * 3);
    const fast = next();
    speed.set([(next() - 0.5) * (1.6 + 3.4 * next()), 0.5 + 3.6 * next() ** 2, -(5 + 17 * fast)], i * 3);
    // Most of them at once.
    kind.set([SCRAPES * next() ** 2.2, next()], i * 2);
  }
  const plane = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute("position", plane.getAttribute("position"));
  geometry.setAttribute("at", new InstancedBufferAttribute(from, 3));
  geometry.setAttribute("speed", new InstancedBufferAttribute(speed, 3));
  geometry.setAttribute("kind", new InstancedBufferAttribute(kind, 2));
  geometry.instanceCount = count;
  const material = new ShaderMaterial({
    name: "set:sparks",
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms: { ...AIR, uSince: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 at, speed;
      attribute vec2 kind;
      uniform float uSince;
      varying vec2 vAcross;
      varying float vLight, vFar;
      // Where it is t seconds after it was struck: up, down, and off the road once more, lower.
      vec3 fly(float t) {
        vec3 p = at + speed * (1.0 - exp(-1.3 * t)) / 1.3;
        float lands = speed.y / 4.9;
        float again = max(0.0, t - lands);
        p.y = at.y + (t < lands ? speed.y * t - 4.9 * t * t : max(0.0, 0.45 * speed.y * again - 4.9 * again * again));
        return p;
      }
      void main() {
        float age = uSince - kind.x;
        float life = ${LIVES.toFixed(2)} * (0.35 + 0.65 * kind.y);
        float t = clamp(age, 0.0, life);
        vec3 p = fly(t);
        vec3 was = fly(max(0.0, t - 0.028));
        vec3 along = p - was + vec3(0.0, 0.0, -0.002);
        vec3 middle = (p + was) * 0.5;
        vec3 eye = cameraPosition - middle;
        vFar = length(eye);
        vec3 side = normalize(cross(along, eye) + vec3(1e-6, 0.0, 0.0));
        middle += along * position.x + side * position.y * max(0.007 + 0.009 * kind.y, vFar * 0.0016);
        vAcross = position.xy * 2.0;
        float burns = 1.0 - t / life;
        vLight = step(0.0, age) * step(age, life) * burns;
        gl_Position = projectionMatrix * viewMatrix * vec4(middle, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vAcross;
      varying float vLight, vFar;
      ${VEIL}
      void main() {
        float body = max(0.0, 1.0 - vAcross.y * vAcross.y) * smoothstep(-1.0, 0.7, vAcross.x) * smoothstep(1.0, 0.8, vAcross.x);
        // White, then yellow, then the orange of metal going cold.
        vec3 c = mix(vec3(1.5, 0.26, 0.03), vec3(5.0, 3.0, 1.4), vLight * vLight);
        gl_FragColor = vec4(c, body * min(1.0, 1.8 * vLight) * smoothstep(0.15, 0.7, vFar) * (1.0 - veil(vFar)));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "sparks";
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  return {
    mesh,
    set(since) {
      mesh.visible = since < SPARKS_LAST;
      if (mesh.visible) material.uniforms.uSince.value = since;
    },
  };
}
