import { AlwaysDepth, BackSide, BufferAttribute, CatmullRomCurve3, Color, LessEqualDepth, Mesh, NoBlending, ShaderMaterial, TubeGeometry, Vector3, Vector4 } from "three";
import { lap } from "../../content";
import { chapterStart, TOTAL_SPAN, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";
import { DUCT } from "../look/passage";
import { PATH } from "../path";

/* The way through the car, from one sector to the next: a dark duct round the camera's own path, from one of the car's
   openings to another. It hides all that is outside it, and what little there is of the car's inside: there are only the
   air, in lines as fine as hairs that go the camera's way, and the light of the way out, in the next sector's colour. */

/** From how far before the line the duct can be looked into through the car's opening, in screens. */
const SEEN = -0.6;
/** How wide it is, in metres. */
const WIDE = 0.17;

/** The car's openings, from its left to its right and from its foot to its top, in metres: from outside the duct is seen
    in there only. The cockpit's, under the edge of the bodywork; and the side pod's. */
const OPENINGS: Partial<Record<StopId, [number, number, number, number]>> = { "lap-delta": [-0.2, 0.2, 0, 0.585], "vehicle-counter": [-0.63, -0.355, 0.13, 0.535] };

/** How far open the way out is `x` screens past the line, 0–1: not before the next sector stands out there. */
export const openAt = (x: number) => smooth(0, 0.08, x);
/** Until then its light is seen, in the next sector's colour: how much of it, 0–1. */
export const lightAt = (x: number) => smooth(-0.13, -0.02, x);
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export type Through = { mesh: Mesh; set(x: number, from: Vec3, to: Vec3, time: number): void };

/** The duct over chapter line i. */
export function buildThrough(i: number): Through {
  const points = Array.from({ length: 9 }, (_, k) => new Vector3(...PATH(chapterStart(i) + (DUCT.in + ((DUCT.out - DUCT.in) * k) / 8) / (TOTAL_SPAN - 1)).pos));
  const curve = new CatmullRomCurve3(points, false, "centripetal");
  const [RINGS, SIDES] = [96, 48];
  const geometry = new TubeGeometry(curve, RINGS, 1, SIDES, false);
  const at = geometry.getAttribute("position");
  const [middle, p] = [new Vector3(), new Vector3()];
  for (let r = 0; r <= RINGS; r++) {
    // The last one is drawn together: a lid over the way out.
    curve.getPointAt(Math.min(r, RINGS - 1) / RINGS, middle);
    const wide = r < RINGS ? WIDE : 0;
    for (let k = r * (SIDES + 1); k < (r + 1) * (SIDES + 1); k++) {
      p.fromBufferAttribute(at, k).sub(middle).multiplyScalar(wide).add(middle);
      at.setXYZ(k, p.x, p.y, p.z);
    }
  }
  // On the inside of a bend its rings crowd together: the lines fade there, or they would crease.
  const room = new Float32Array(at.count).fill(1);
  const each = curve.getLength() / RINGS;
  for (let r = 1; r < RINGS - 1; r++) {
    curve.getTangentAt(r / RINGS, middle);
    for (let k = r * (SIDES + 1); k < (r + 1) * (SIDES + 1); k++) {
      const on = p.fromBufferAttribute(at, k + SIDES + 1).dot(middle) - p.fromBufferAttribute(at, k - SIDES - 1).dot(middle);
      room[k] = smooth(0.4, 0.85, on / (2 * each));
    }
  }
  geometry.setAttribute("room", new BufferAttribute(room, 1));
  const material = new ShaderMaterial({
    name: "set:through",
    side: BackSide,
    // Over everything, the glowing things too, so it is drawn with them, after them all.
    transparent: true,
    blending: NoBlending,
    defines: { RINGS: RINGS.toFixed(1), WIDE },
    uniforms: { uOpening: { value: new Vector4(...OPENINGS[lap.stops[i].id as StopId]!) }, uMouth: { value: points[0] }, uAxis: { value: curve.getTangentAt(0) }, uOutside: { value: 0 }, uLight: { value: 0 }, uFrom: { value: new Color() }, uTo: { value: new Color() }, uOpen: { value: 0 }, uTime: { value: 0 }, uLong: { value: curve.getLength() } },
    vertexShader: /* glsl */ `
      attribute float room;
      varying float vRoom;
      varying vec2 vUv;
      varying vec3 vAt;
      void main() {
        vRoom = room;
        vUv = uv;
        vAt = (modelMatrix * vec4(position, 1.0)).xyz;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFrom, uTo;
      uniform vec3 uMouth, uAxis;
      uniform vec4 uOpening;
      uniform mat4 projectionMatrix;
      uniform float uOpen, uLight, uOutside, uTime, uLong;
      varying float vRoom;
      varying vec2 vUv;
      varying vec3 vAt;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      /** The air: \`lanes\` lines round it, each its own brightness and length, that sway together, as fine at the lens as far off. */
      float air(float lanes, float seed) {
        float along = vUv.x * uLong;
        float across = vUv.y * lanes + 0.55 * sin(along * 5.0 + vUv.y * 12.566 + seed);
        float fine = fwidth(across);
        float lane = mod(floor(across), lanes);
        float n = hash(vec2(lane, seed));
        float m = hash(vec2(lane, seed + 7.0));
        float off = abs(fract(across) - 0.5) / max(fine, 1e-4);
        float hair = exp(-off * off / (0.5 + 1.6 * n * n)) * min(1.0, 0.45 / max(fine, 1e-4));
        // Bright at its head, and gone along its tail.
        float d = fract(along * (0.7 + 0.8 * m) - uTime * (0.10 + 0.12 * n) + m * 9.0);
        return hair * pow(d, 2.5) * smoothstep(1.0, 0.97, d) * (0.25 + 1.6 * n * n * n);
      }
      void main() {
        vec3 way = vAt - cameraPosition;
        float far = length(way);
        // From outside, only what is seen through its mouth.
        float dim = 1.0;
        gl_FragDepth = gl_FragCoord.z;
        if (uOutside > 0.5) {
          float s = dot(uMouth - cameraPosition, uAxis) / dot(way, uAxis);
          vec3 at = cameraPosition + way * s;
          // As the lens comes to the edge of the bodywork it no longer hides what is over it: the dark does.
          float close = 0.3 * smoothstep(0.24, 0.13, distance(cameraPosition, uMouth));
          vec2 edge = min(at.xy - uOpening.xz, uOpening.yw - at.xy) + close;
          float inside = min(min(edge.x, edge.y), WIDE - distance(at, uMouth));
          if (s <= 0.0 || s > 1.0 || inside < 0.0) discard;
          dim = smoothstep(0.0, 0.03, inside);
          // It stands in the opening as a picture does: before what closes that, a hand's breadth further in.
          vec4 clip = projectionMatrix * viewMatrix * vec4(at, 1.0);
          gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
        }
        // The lid: the light of the way out, which opens from its middle.
        float rim = (1.0 - vUv.x) * RINGS;
        if (rim < 1.0) {
          if (rim < uOpen * 1.02) discard;
          gl_FragColor = vec4(mix(uTo, vec3(1.0), 0.35) * uLight * (0.05 + 0.5 * exp(-rim * rim * 3.0) + 0.6 * uOpen * exp(-(rim - uOpen) * 9.0)), 1.0);
          #include <colorspace_fragment>
          return;
        }
        float left = (1.0 - vUv.x) * uLong;
        // What light there is on the wall: from behind, and from the way out once it is open.
        vec3 wall = uFrom * 0.035 * exp(-vUv.x * uLong * 9.0) * (1.0 - uOpen) + mix(uTo, vec3(1.0), 0.2) * uLight * (0.02 * exp(-left * 14.0) + 0.25 * exp(-left * 110.0));
        float lines = (air(46.0, 3.0) + 0.7 * air(27.0, 11.0)) * smoothstep(0.1, 0.3, far) * smoothstep(0.05, 0.18, left) * vRoom;
        vec3 hue = mix(uFrom, uTo, smoothstep(0.35, 0.6, vUv.x));
        gl_FragColor = vec4(wall + mix(hue, vec3(1.0), 0.35) * lines * 2.0 * dim, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = `through:${i}`;
  mesh.renderOrder = 30;
  mesh.visible = false;
  return {
    mesh,
    set(x, from, to, time) {
      mesh.visible = x > SEEN && x < DUCT.out;
      if (!mesh.visible) return;
      // In the car's opening until the camera is in it; then there is nothing else.
      material.depthFunc = x < DUCT.in ? LessEqualDepth : AlwaysDepth;
      material.uniforms.uOutside.value = Number(x < DUCT.in);
      material.uniforms.uOpen.value = openAt(x);
      material.uniforms.uLight.value = lightAt(x);
      material.uniforms.uTime.value = time;
      material.uniforms.uFrom.value.setRGB(...from);
      material.uniforms.uTo.value.setRGB(...to);
    },
  };
}
