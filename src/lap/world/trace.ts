import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  Mesh,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
} from "three";
import { circuit } from "../circuit";
import { KEYFRAMES } from "../path";
import { SIGNAL } from "./line";

/* The speed trace: the reader's own scroll speed, drawn as a line above the racing line by a pen that
   runs a little ahead of the camera, with a hairline down to the asphalt every few metres. Scrolling on
   draws it; scrolling back erases it. It is the site's "show the work" in the lap's own terms: the record
   of how this visitor drove. */

/** Metres of lap per bin: one height per bin. */
export const BIN = 1;
/** The pen runs this far ahead of the camera (metres), so what it draws is in shot. */
export const LEAD = 60;
/** A hairline every this many bins. */
const HAIR_EVERY = 4;

/** Height above the ground (metres) of the trace at a speed: 0.5 m standing still, 3 m at 360 km/h. */
export function traceHeight(kmh: number): number {
  const k = Number.isFinite(kmh) ? Math.min(360, Math.max(0, kmh)) : 0;
  return 0.5 + (2.5 * k) / 360;
}

/** The trace's heights, one per bin; 0 means nothing drawn there. `head` is the first bin not drawn. */
export class SpeedTrace {
  readonly heights: Float32Array;
  head = 0;
  constructor(readonly bins: number) {
    this.heights = new Float32Array(bins);
  }
  private clamp(bin: number) {
    return Math.min(this.bins, Math.max(0, Math.floor(bin)));
  }
  /** Empty, with the pen at a bin. */
  reset(bin: number): void {
    this.heights.fill(0);
    this.head = Number.isNaN(bin) ? 0 : this.clamp(bin);
  }
  /** Move the pen to a bin: forward writes the speed into the bins it passes, back erases them. Returns
      the bins changed, or null if none did. */
  advance(bin: number, kmh: number): { from: number; to: number } | null {
    if (Number.isNaN(bin)) return null;
    const to = this.clamp(bin);
    if (to === this.head) return null;
    const changed = to > this.head ? { from: this.head, to } : { from: to, to: this.head };
    this.heights.fill(to > this.head ? traceHeight(kmh) : 0, changed.from, changed.to);
    this.head = to;
    return changed;
  }
}

/** The camera's lap position over the keyframes, never going back. */
const KEYS = (() => {
  const keys = KEYFRAMES.map((k) => ({ at: k.at, u: k.u ?? 0 }));
  for (let i = 1; i < keys.length; i++) keys[i].u = Math.max(keys[i].u, keys[i - 1].u);
  return keys;
})();

/** The camera's lap position at lap progress t, as a running maximum, so the pen never moves back while
    the reader scrolls on. */
export function penU(t: number): number {
  if (!(t > KEYS[0].at)) return KEYS[0].u;
  const last = KEYS[KEYS.length - 1];
  if (t >= last.at) return last.u;
  let i = 0;
  while (KEYS[i + 1].at <= t) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  return a.u + ((t - a.at) / (b.at - a.at)) * (b.u - a.u);
}

const binOf = (u: number) => Math.floor((u * circuit.length + LEAD) / BIN);
const FIRST_BIN = binOf(penU(0));
/** The pen's bin at lap progress t, counted from where it starts at t = 0. */
export const penBin = (t: number) => binOf(penU(t)) - FIRST_BIN;

const vertexShader = /* glsl */ `
attribute float aHeight;
attribute float aSide;
#ifdef HAIRLINE
attribute float aTop;
#else
attribute vec3 aTangent;
#endif
uniform float uPixels;
uniform vec2 uResolution;
varying float vDrawn;
varying float vNear;
#include <fog_pars_vertex>
void main() {
  vDrawn = aHeight > 0.0 ? 1.0 : 0.0;
  #ifdef HAIRLINE
    vec3 centre = position + vec3(0.0, aTop > 0.5 ? aHeight : 0.05, 0.0);
    vec3 along = vec3(0.0, 1.0, 0.0);
  #else
    vec3 centre = position + vec3(0.0, aHeight, 0.0);
    vec3 along = aTangent;
  #endif
  // A line of the same width in pixels near and far: widened across its own direction on screen.
  vec4 mvPosition = modelViewMatrix * vec4(centre, 1.0);
  vec4 a = projectionMatrix * mvPosition;
  vec4 b = projectionMatrix * modelViewMatrix * vec4(centre + along * 0.1, 1.0);
  vec2 dir = b.xy / b.w - a.xy / a.w;
  dir = length(dir) > 0.0 ? normalize(dir * uResolution) : vec2(1.0, 0.0);
  vec2 across = vec2(-dir.y, dir.x);
  a.xy += across * aSide * uPixels / uResolution * a.w;
  gl_Position = a;
  // Faded out right by the camera, where it would sweep across the screen.
  vNear = smoothstep(4.0, 12.0, -mvPosition.z);
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vDrawn;
varying float vNear;
#include <fog_pars_fragment>
void main() {
  // A stretch between a drawn bin and an empty one is not drawn at all.
  if (vDrawn < 0.999) discard;
  float b = uOpacity * vNear;
  #ifdef USE_FOG
    b *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor = vec4(uColor * b, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** A trace material: `pixels` is the line's width on screen, in CSS pixels. */
function material(opacity: number, pixels: number, hairline: boolean) {
  return new ShaderMaterial({
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        uColor: { value: new Color(SIGNAL) },
        uOpacity: { value: opacity },
        uPixels: { value: pixels },
        uWidth: { value: pixels },
        uResolution: { value: new Vector2(1, 1) },
      },
    ]),
    defines: hairline ? { HAIRLINE: "" } : {},
    vertexShader,
    fragmentShader,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
  });
}

/** The trace's meshes over the racing line, and how to move its pen. */
export function buildTrace(): {
  mesh: Group;
  reset(t: number): void;
  update(t: number, kmh: number): void;
  state(): { head: number; drawn: number; pen: number };
} {
  const bins = penBin(1) + 1;
  const trace = new SpeedTrace(bins);
  const centre = (i: number) => {
    const u = ((FIRST_BIN + i) * BIN) / circuit.length;
    return { u, p: circuit.at(u, circuit.line(u), 0) };
  };

  // The line: two vertices per bin, either side of its centre.
  const sPos: number[] = [];
  const sTan: number[] = [];
  const sSide: number[] = [];
  const sIdx: number[] = [];
  for (let i = 0; i < bins; i++) {
    const { u, p } = centre(i);
    const t = circuit.tangent(u);
    sPos.push(...p, ...p);
    sTan.push(...t, ...t);
    sSide.push(-1, 1);
    if (i < bins - 1) sIdx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  const strip = new BufferGeometry();
  strip.setAttribute("position", new Float32BufferAttribute(sPos, 3));
  strip.setAttribute("aTangent", new Float32BufferAttribute(sTan, 3));
  strip.setAttribute("aSide", new Float32BufferAttribute(sSide, 1));
  const sHeight = new Float32BufferAttribute(new Float32Array(bins * 2), 1).setUsage(DynamicDrawUsage);
  strip.setAttribute("aHeight", sHeight);
  strip.setIndex(sIdx);

  // The hairlines: four vertices each, from the asphalt up to the line.
  const hairs = Math.ceil(bins / HAIR_EVERY);
  const hPos: number[] = [];
  const hSide: number[] = [];
  const hTop: number[] = [];
  const hIdx: number[] = [];
  for (let k = 0; k < hairs; k++) {
    const { p } = centre(k * HAIR_EVERY);
    for (let v = 0; v < 4; v++) hPos.push(...p);
    hSide.push(-1, 1, -1, 1);
    hTop.push(0, 0, 1, 1);
    hIdx.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k + 1, 4 * k + 3, 4 * k + 2);
  }
  const hair = new BufferGeometry();
  hair.setAttribute("position", new Float32BufferAttribute(hPos, 3));
  hair.setAttribute("aSide", new Float32BufferAttribute(hSide, 1));
  hair.setAttribute("aTop", new Float32BufferAttribute(hTop, 1));
  const hHeight = new Float32BufferAttribute(new Float32Array(hairs * 4), 1).setUsage(DynamicDrawUsage);
  hair.setAttribute("aHeight", hHeight);
  hair.setIndex(hIdx);

  for (const g of [strip, hair]) {
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 4;
  }
  const line = new Mesh(strip, material(0.85, 3, false));
  line.name = "speed-trace";
  const lines = new Mesh(hair, material(0.4, 1, true));
  lines.name = "speed-trace-hairlines";
  const group = new Group();
  group.name = "speed-trace-group";
  group.add(line, lines);
  // The width is in pixels of whatever it's drawn into: the canvas, or a smaller target at a lower tier.
  const size = new Vector2();
  for (const m of [line, lines]) {
    m.renderOrder = 2;
    m.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget();
      if (target) size.set(target.width, target.height);
      else renderer.getDrawingBufferSize(size);
      const u = (m.material as ShaderMaterial).uniforms;
      u.uResolution.value.copy(size);
      u.uPixels.value = u.uWidth.value * renderer.getPixelRatio();
    };
  }

  const drawTo = (head: number) => {
    strip.setDrawRange(0, Math.max(0, head - 1) * 6);
    hair.setDrawRange(0, Math.ceil(head / HAIR_EVERY) * 6);
  };
  const write = ({ from, to }: { from: number; to: number }) => {
    const s = sHeight.array as Float32Array;
    for (let b = from; b < to; b++) s[2 * b] = s[2 * b + 1] = trace.heights[b];
    sHeight.addUpdateRange(2 * from, 2 * (to - from));
    sHeight.needsUpdate = true;
    const k0 = Math.ceil(from / HAIR_EVERY);
    const k1 = Math.floor((to - 1) / HAIR_EVERY);
    if (k1 >= k0) {
      const h = hHeight.array as Float32Array;
      for (let k = k0; k <= k1; k++) h.fill(trace.heights[k * HAIR_EVERY], 4 * k, 4 * k + 4);
      hHeight.addUpdateRange(4 * k0, 4 * (k1 - k0 + 1));
      hHeight.needsUpdate = true;
    }
  };
  drawTo(0);

  let lastT = 0;
  return {
    mesh: group,
    reset(t) {
      lastT = t;
      trace.reset(penBin(t));
      for (const a of [sHeight, hHeight]) {
        (a.array as Float32Array).fill(0);
        a.clearUpdateRanges();
        a.needsUpdate = true;
      }
      drawTo(trace.head);
    },
    update(t, kmh) {
      lastT = t;
      const changed = trace.advance(penBin(t), kmh);
      if (!changed) return;
      write(changed);
      drawTo(trace.head);
    },
    state() {
      let drawn = 0;
      for (const h of trace.heights) if (h > 0) drawn++;
      return { head: trace.head, drawn, pen: penBin(lastT) };
    },
  };
}
