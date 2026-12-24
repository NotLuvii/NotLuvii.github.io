import { Color, CustomBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, PlaneGeometry, ShaderMaterial, SrcAlphaFactor, ZeroFactor } from "three";
import type { Vec3 } from "../keyframes";
import { AIR, VEIL } from "./air";

/* The lights that stream past the car as it drives from one section to the next: lamps along both sides of
   the road, each drawn out into a line by the speed. They stand on the road, which runs under the car, so they
   go by exactly as fast as the sets and the gantry do, either way. When it falls they hang all round it, and
   go up past it as fast as it falls. */

/** The stretch of road they stand on, which repeats. */
const STRETCH = 46;

/** The same scatter every time, as the dust's. */
function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export type Stream = { mesh: Mesh; set(o: { from: Vec3; to: Vec3; turn: number; speed: number; run: number; fall?: number; floor?: [y: number, there: number] }): void };

export function buildStream(count: number): Stream {
  const next = random(23);
  const at = new Float32Array(count * 3);
  const kind = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1;
    // Most of them low, at the height of the kerbs and the barriers; none where the car or the camera goes.
    const low = next() < 0.72;
    at.set([side * (2.9 + next() ** 1.6 * 6), low ? 0.04 + next() * 0.5 : 0.7 + next() * 3.2, next() * STRETCH], i * 3);
    kind.set([next(), next()], i * 2);
  }
  const plane = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute("position", plane.getAttribute("position"));
  geometry.setAttribute("at", new InstancedBufferAttribute(at, 3));
  geometry.setAttribute("kind", new InstancedBufferAttribute(kind, 2));
  geometry.instanceCount = count;
  const material = new ShaderMaterial({
    name: "set:stream",
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms: { ...AIR, uFrom: { value: new Color() }, uTo: { value: new Color() }, uTurn: { value: 0 }, uSpeed: { value: 0 }, uRun: { value: 0 }, uFalls: { value: 0 }, uFloor: { value: [0, 0] } },
    vertexShader: /* glsl */ `
      attribute vec3 at;
      attribute vec2 kind;
      uniform float uSpeed, uRun, uFalls;
      uniform vec2 uFloor;
      varying float vOver;
      varying vec2 vAcross;
      varying float vFar;
      varying float vKind;
      void main() {
        // Drawn out by the speed, along the road.
        float len = mix(0.1, 4.0 + 9.0 * kind.x, uSpeed);
        float thick = mix(0.012, 0.05, kind.y * kind.y);
        float z = mod(at.z - uRun, ${STRETCH.toFixed(1)}) - ${(STRETCH / 2).toFixed(1)};
        vec3 p = vec3(at.xy, z + position.x * len);
        vec3 axis = vec3(0.0, 0.0, 1.0);
        if (uFalls > 0.5) {
          // Round the car instead of along the road, and going up. uRun is how far it has fallen.
          float turn = at.z * ${((2 * Math.PI) / STRETCH).toFixed(5)};
          float y = mod(fract(kind.x * 37.7) * ${STRETCH.toFixed(1)} + uRun, ${STRETCH.toFixed(1)}) - ${(STRETCH / 2).toFixed(1)};
          p = vec3(cos(turn) * (abs(at.x) + 0.6), y + position.x * len, sin(turn) * (abs(at.x) + 0.6));
          axis = vec3(0.0, 1.0, 0.0);
        }
        // It turns about its own line to face the camera, and is never thinner than a pixel or so.
        vec3 eye = cameraPosition - p;
        vec3 side = normalize(cross(axis, eye) + vec3(1e-5, 0.0, 0.0));
        float d = length(eye);
        p += side * position.y * max(thick, d * 0.0016);
        vAcross = position.xy * 2.0;
        vFar = d;
        // They end softly on the floor that is coming up.
        vOver = mix(1.0, smoothstep(uFloor.x, uFloor.x + 2.5, p.y), uFloor.y);
        vKind = kind.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFrom, uTo;
      uniform float uTurn, uSpeed;
      varying vec2 vAcross;
      varying float vFar;
      varying float vKind;
      varying float vOver;
      ${VEIL}
      void main() {
        // Never under nothing: past its edge a line would take light away.
        float body = max(0.0, 1.0 - vAcross.y * vAcross.y) * smoothstep(1.0, 0.2, abs(vAcross.x));
        // Each turns to the new section's colour at its own moment, as the gantry goes by.
        vec3 hue = mix(uFrom, uTo, smoothstep(vKind * 0.5, vKind * 0.5 + 0.5, uTurn));
        vec3 c = hue + vec3(dot(hue, vec3(0.333))) * pow(max(body, 0.0), 3.0);
        gl_FragColor = vec4(c * (1.1 + 1.5 * vKind), body * smoothstep(0.02, 0.45, uSpeed) * vOver * smoothstep(0.4, 1.6, vFar) * (1.0 - veil(vFar)));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "stream";
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.visible = false;
  const u = material.uniforms;
  return {
    mesh,
    set(o) {
      mesh.visible = o.speed > 0.02;
      u.uFrom.value.setRGB(...o.from);
      u.uTo.value.setRGB(...o.to);
      u.uTurn.value = o.turn;
      u.uSpeed.value = o.speed;
      u.uRun.value = o.fall ?? o.run;
      u.uFloor.value = o.floor ?? [0, 0];
      u.uFalls.value = o.fall === undefined ? 0 : 1;
    },
  };
}
