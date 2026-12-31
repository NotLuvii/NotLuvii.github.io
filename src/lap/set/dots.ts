import { BufferAttribute, BufferGeometry, Color, CustomBlending, OneFactor, Points, ShaderMaterial, SrcAlphaFactor, Vector2, type WebGLRenderer, ZeroFactor } from "three";
import type { Vec3 } from "../keyframes";
import { rng } from "../random";
import { AIR, VEIL } from "./air";
import { SCATTER, SCATTERS } from "./scatter";

/* Things made of points of light, where a model would be: the start lights, the gates between chapters, the timing
   tower's rows. Each point has its place, and hangs loose about it until its group is lit. */

export type Dot = { at: Vec3; tint: Vec3; /** How large it is (m). */ size: number; /** What it lights with, 0–7. */ group?: number };

export type Dots = {
  points: Points;
  /** How far each group is lit, 0–1. */
  readonly lit: number[];
  /** Lights each group as `want` says, in a moment; at once where time stands still (`dt` undefined). */
  light(want: (group: number) => number, dt: number | undefined): void;
  /** How much of it all is there, 0–1: what is not has flown apart. `color` times each point's own. */
  set(o: { solid?: number; color?: Vec3; time?: number }): void;
  /** Other points instead. */
  put(dots: Dot[]): void;
};

/** The size of what is being drawn to, the screen or the floor's mirror: points are measured in its pixels. */
const size = new Vector2();
export function pixelsHigh(renderer: WebGLRenderer): number {
  return renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
}

/** `dim`: how much of its light a point gives before it is lit; `loose`: how far off its place it is till then (m);
    `near`: how near the lens it fades out (m); `reads`: it is lettering, the right way round from either side;
    `read`: it is small, and read: its points have a distance of their own, for the lens to be sharp at. */
export function buildDots(name: string, dots: Dot[], { dim = 1, loose = 0, near = [0.6, 1.6], reads = false, read = false }: { dim?: number; loose?: number; near?: [number, number]; reads?: boolean; read?: boolean } = {}): Dots {
  const lit = Array.from({ length: 8 }, () => 0);
  const uniforms = { ...AIR, ...SCATTER, uLit: { value: lit }, uDim: { value: dim }, uLoose: { value: loose }, uReads: { value: Number(reads) }, uNear: { value: new Vector2(...near) }, uSolid: { value: 1 }, uColor: { value: new Color(1, 1, 1) }, uTime: { value: 0 }, uHeight: { value: 900 } };
  const material = new ShaderMaterial({
    name: "set:dots",
    transparent: true,
    depthWrite: read,
    // Added to the picture, but not to its alpha.
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 tint;
      attribute vec3 does;
      uniform float uLit[8];
      uniform float uReads, uDim, uLoose, uSolid, uTime, uHeight;
      uniform vec2 uNear;
      uniform vec3 uColor;
      varying vec3 vLight;
      ${VEIL}
      ${SCATTERS}
      void main() {
        float lit = uLit[int(does.x + 0.5)];
        float kind = does.z;
        vec3 way = vec3(sin(kind * 91.0), sin(kind * 47.0), cos(kind * 73.0));
        vec3 p = position;
        if (uReads > 0.0 && cameraPosition.z < modelMatrix[3].z) p.x = -p.x;
        p += way * uLoose * (1.0 - lit) * (0.8 + 0.2 * sin(uTime * 1.3 + kind * 40.0));
        p += way * 1.6 * (1.0 - uSolid) * (1.0 - uSolid);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = max(-mv.z, 0.01);
        float wide = 2.0 * does.y * projectionMatrix[1][1] * uHeight * 0.5 / d;
        gl_PointSize = clamp(wide, 1.5, 40.0);
        gl_Position = scattered(projectionMatrix * mv, kind);
        // What would be under a pixel and a half gives as much less light.
        float small = min(1.0, wide * wide / 2.25);
        vLight = tint * uColor * mix(uDim, 1.0, lit) * uSolid * small * smoothstep(uNear.x, uNear.y, d - uBack) * (1.0 - veil(length(mv.xyz)));
        if (max(vLight.r, max(vLight.g, vLight.b)) < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vLight;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        gl_FragColor = vec4(vLight * exp(-r * r * 2.5) * (1.0 - smoothstep(0.8, 1.0, r)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const points = new Points(new BufferGeometry(), material);
  points.name = `dots:${name}`;
  points.frustumCulled = false;
  points.renderOrder = 2;
  points.onBeforeRender = (renderer) => {
    uniforms.uHeight.value = pixelsHigh(renderer);
    material.uniformsNeedUpdate = true;
  };
  const put = (dots: Dot[]) => {
    const next = rng(23);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(dots.flatMap((d) => d.at)), 3));
    geometry.setAttribute("tint", new BufferAttribute(new Float32Array(dots.flatMap((d) => d.tint)), 3));
    geometry.setAttribute("does", new BufferAttribute(new Float32Array(dots.flatMap((d) => [d.group ?? 0, d.size, next()])), 3));
    points.geometry.dispose();
    points.geometry = geometry;
  };
  put(dots);
  return {
    points,
    lit,
    put,
    light(want, dt) {
      const k = dt === undefined ? 1 : 1 - Math.exp(-dt * 16);
      for (let i = 0; i < lit.length; i++) lit[i] += (want(i) - lit[i]) * k;
    },
    set({ solid, color, time }) {
      if (solid !== undefined) uniforms.uSolid.value = solid;
      if (color) uniforms.uColor.value.setRGB(...color);
      if (time !== undefined) uniforms.uTime.value = time;
    },
  };
}

/** The five start lights, four lamps in each, in two rows: `step` metres apart, `z` ahead of the car, their middle at
    `x`. They face the car, so the first is at its driver's left, which is at +x. */
export function startLamps(step: number, z: number, x: number, light: boolean): Dot[] {
  const out: Dot[] = [];
  const [far, apart] = [0.112, light ? 0.026 : 0.0175];
  const HIGH = 2.35;
  for (let i = 0; i < 5; i++)
    for (const [dx, dy] of [[-0.14, 0.3], [0.14, 0.3], [-0.14, -0.1], [0.14, -0.1]])
      for (let r = -Math.ceil(far / apart); r <= far / apart; r++)
        for (let q = -Math.ceil(far / apart) - 1; q <= far / apart + 1; q++) {
          const [px, py] = [(q + (r % 2 ? 0.5 : 0)) * apart, r * apart * 0.87];
          const off = Math.hypot(px, py) / far;
          if (off > 1) continue;
          // Brightest at its middle.
          const k = 1.15 - 0.55 * off * off;
          out.push({ at: [x + (2 - i) * step + dx + px, HIGH + dy + py, z], tint: [8 * k, 0.37 * k, 0.08 * k], size: apart * 0.62, group: i });
        }
  return out;
}

/** A dot for each pixel of a picture that has ink on it, `pitch` metres apart, about the picture's middle. */
export function inked({ data, width, height }: { data: Uint8ClampedArray; width: number; height: number }, pitch: number, group = 0, power = 1): Dot[] {
  const out: Dot[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = data[i + 3] / 255;
      if (a < 0.12) continue;
      const c = new Color().setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, "srgb");
      out.push({ at: [(x + 0.5 - width / 2) * pitch, (height / 2 - y - 0.5) * pitch, 0], tint: [c.r * a * power, c.g * a * power, c.b * a * power], size: pitch * 0.72, group });
    }
  return out;
}
