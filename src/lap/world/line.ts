import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from "three";
import { lap } from "../../content";
import { globalT, TOTAL_SPAN } from "../chapters";
import { circuit } from "../circuit";
import { LANDMARKS } from "../landmarks";

/* The racing line: the site's thread, a lime core with a soft glow, laid on the asphalt along the line
   the camera drives. At each tool's reading moment a brighter band runs along it past the tool's landmark.
   The band's place comes from scroll progress, never from time, so the lap still draws only when the reader
   moves. */

export const SIGNAL = 0xd4ff3a;
/** How much brighter than white the line's core is drawn, so the look's bloom catches it (and nothing
    darker). The colour stays the signal colour. */
export const LINE_HDR = 2.4;
const HALF_WIDTH = 0.9;
const STEPS = 3200;
/** How far either side of a reading moment the pulse shows: 0.6 of a screen of scrolling. */
const WINDOW = 0.6 / (TOTAL_SPAN - 1);
/** The pulse runs this far either side of the landmark (metres) as the reader scrolls through its window. */
const RUN = 70;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrap = (u: number) => u - Math.floor(u);

/** Each tool's reading moment (halfway through its chapter) and the lap position of its landmark. */
const MOMENTS = [1, 2, 3].map((i) => ({ at: globalT(i, 0.5), u: LANDMARKS.find((l) => l.stop === lap.stops[i].id)!.u }));

/** How bright the pulse is (0 to 1) at lap progress t, and where along the lap (0 to 1) it is. */
export function pulse(t: number): { strength: number; u: number } {
  for (const m of MOMENTS) {
    const x = (t - m.at) / WINDOW;
    if (Math.abs(x) < 1) return { strength: 1 - smoothstep(0, 1, Math.abs(x)), u: wrap(m.u + (x * RUN) / circuit.length) };
  }
  return { strength: 0, u: 0 };
}

const vertexShader = /* glsl */ `
attribute float aU;
attribute float aAcross;
varying float vU;
varying float vAcross;
varying float vNear;
#include <fog_pars_vertex>
void main() {
  vU = aU;
  vAcross = aAcross;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  // Faded right under the camera, where it would fill the bottom of the screen.
  vNear = 0.25 + 0.75 * smoothstep(3.0, 16.0, -mvPosition.z);
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */ `
uniform vec3 uColor;
uniform float uPulse;
uniform float uPulseU;
uniform float uLength;
varying float vU;
varying float vAcross;
varying float vNear;
#include <fog_pars_fragment>
void main() {
  float a = abs(vAcross);
  float core = 1.0 - smoothstep(0.16, 0.24, a);
  float glow = (1.0 - smoothstep(0.0, 1.0, a)) * 0.22;
  float metres = abs(fract(vU - uPulseU + 0.5) - 0.5) * uLength;
  float band = 1.0 - smoothstep(0.0, 10.0, metres);
  float b = (core + glow) * (1.0 + 1.5 * uPulse * band) * vNear;
  #ifdef USE_FOG
    b *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor = vec4(uColor * b, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The racing line's ribbon: 1.8 m wide about circuit.line(u), 4 cm above the ground, with each vertex's
    lap position (aU) and place across the line (aAcross, -1 to 1). */
export function buildLine(): Mesh {
  const pos: number[] = [];
  const us: number[] = [];
  const across: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const u = i / STEPS;
    const c = circuit.line(u);
    pos.push(...circuit.at(u, c - HALF_WIDTH, 0.04), ...circuit.at(u, c + HALF_WIDTH, 0.04));
    us.push(u, u);
    across.push(-1, 1);
    if (i < STEPS) {
      const a = 2 * i;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("aU", new Float32BufferAttribute(us, 1));
  g.setAttribute("aAcross", new Float32BufferAttribute(across, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();

  const material = new ShaderMaterial({
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      { uColor: { value: new Color(SIGNAL).multiplyScalar(LINE_HDR) }, uPulse: { value: 0 }, uPulseU: { value: 0 }, uLength: { value: circuit.length } },
    ]),
    vertexShader,
    fragmentShader,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const line = new Mesh(g, material);
  line.name = "racing-line";
  line.renderOrder = 1;
  return line;
}

/** Point the line's pulse at lap progress t. */
export function setPulse(line: Mesh, t: number): void {
  const p = pulse(t);
  const u = (line.material as ShaderMaterial).uniforms;
  u.uPulse.value = p.strength;
  u.uPulseU.value = p.u;
}
