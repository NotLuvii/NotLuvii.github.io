import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import type { Vec3 } from "../keyframes";

/* What stands behind every set: coloured haze, lit from one side, slowly turning. No horizon and no
   scenery: the floor thins out into it, so there is never an edge to look at. */

export type Haze = { mesh: Mesh; set(h: { deep: Vec3; haze: Vec3; glow: Vec3; from: Vec3; size: number }, time: number, camera: Vec3): void };

export function buildHaze(): Haze {
  const material = new ShaderMaterial({
    name: "set:haze",
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uDeep: { value: new Color() }, uHaze: { value: new Color() }, uGlow: { value: new Color() }, uFrom: { value: new Vector3(0, 0.1, -1) }, uSize: { value: 0.5 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uDeep, uHaze, uGlow, uFrom;
      uniform float uSize, uTime;
      varying vec3 vDir;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x), f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 d = normalize(vDir);
        vec3 q = d * vec3(2.2, 3.4, 2.2) + vec3(uTime * 0.03, -uTime * 0.012, uTime * 0.02);
        float n = noise(q) * 0.55 + noise(q * 2.1 + 7.0) * 0.3 + noise(q * 4.3 + 3.0) * 0.15;
        float near = max(dot(d, normalize(uFrom)), 0.0);
        float wide = pow(near, 1.0 / max(uSize, 0.02));
        float core = pow(near, 9.0 / max(uSize, 0.02));
        // Haze lies low and thins upward; the billows only show where light passes through them.
        float low = 1.0 - smoothstep(-0.15, 0.75, d.y);
        float billow = smoothstep(0.25, 0.8, n);
        vec3 c = mix(uDeep, uHaze, low * (0.3 + 0.7 * billow) * (0.35 + 0.65 * smoothstep(-0.4, 1.0, dot(d, normalize(uFrom)))));
        c += uGlow * (wide * (0.12 + 0.88 * billow) * 0.6 + core * 0.7);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(60, 32, 24), material);
  mesh.name = "haze";
  mesh.frustumCulled = false;
  // After everything solid, so none of it is worked out behind the car or a screen.
  mesh.renderOrder = 1;
  const u = material.uniforms;
  return {
    mesh,
    set(h, time, camera) {
      mesh.position.set(...camera);
      u.uDeep.value.setRGB(...h.deep);
      u.uHaze.value.setRGB(...h.haze);
      u.uGlow.value.setRGB(...h.glow);
      u.uFrom.value.set(...h.from);
      u.uSize.value = h.size;
      u.uTime.value = time;
    },
  };
}
