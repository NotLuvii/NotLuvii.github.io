import { AddEquation, BufferAttribute, type BufferGeometry, CatmullRomCurve3, CustomBlending, CylinderGeometry, DoubleSide, IcosahedronGeometry, Mesh, OneFactor, Quaternion, ShaderMaterial, SrcAlphaFactor, TubeGeometry, Vector3, ZeroFactor } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "../keyframes";
import { AIR, VEIL } from "./air";

/* Thin lines and points of light, drawn over a part of the car to show what a project does with it. Each is drawn
   on from its start to its end; all of a drawing's are one mesh. */

/** `r`: how thick, in metres. `from`, `to`: the stretch of the drawing in which it is drawn on, 0–1. */
type Common = { color: Vec3; r: number; from?: number; to?: number };
export type Wire = Common & ({ curve: Vec3[] } | { line: Vec3[] } | { dot: Vec3 });

const UP = new Vector3(0, 1, 0);
/** When each corner of a shape is drawn, and its colour. */
function mark(g: BufferGeometry, color: Vec3, when: (i: number) => number): BufferGeometry {
  const n = g.getAttribute("position").count;
  const [at, hue] = [new Float32Array(n), new Float32Array(n * 3)];
  for (let i = 0; i < n; i++) {
    at[i] = when(i);
    hue.set(color, i * 3);
  }
  for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
  g.setAttribute("when", new BufferAttribute(at, 1));
  g.setAttribute("hue", new BufferAttribute(hue, 3));
  return g.index ? g.toNonIndexed() : g;
}

function shapes(w: Wire): BufferGeometry[] {
  const { from = 0, to = 1, r, color } = w;
  if ("dot" in w) return [mark(new IcosahedronGeometry(r, 1).translate(...w.dot), color, () => from)];
  if ("curve" in w) {
    const steps = w.curve.length * 6;
    const g = new TubeGeometry(new CatmullRomCurve3(w.curve.map((p) => new Vector3(...p)), false, "centripetal"), steps, r, 5, false);
    const uv = g.getAttribute("uv");
    const along = Float32Array.from({ length: uv.count }, (_, i) => uv.getX(i));
    return [mark(g, color, (i) => from + (to - from) * along[i])];
  }
  const points = w.line.map((p) => new Vector3(...p));
  const lengths = points.slice(1).map((p, i) => p.distanceTo(points[i]));
  const all = lengths.reduce((a, b) => a + b, 0);
  let gone = 0;
  return lengths.map((length, i) => {
    const g = new CylinderGeometry(r, r, length + r, 5, 1, true).translate(0, length / 2, 0);
    const heights = g.getAttribute("position");
    const share = Float32Array.from({ length: heights.count }, (_, k) => heights.getY(k));
    const d = points[i + 1].clone().sub(points[i]).normalize();
    g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, d)).translate(points[i].x, points[i].y, points[i].z);
    const start = gone;
    gone += length;
    return mark(g, color, (k) => from + ((to - from) * (start + share[k])) / all);
  });
}

export type Wires = { mesh: Mesh; set(head: number, power: number): void };

/** `power`: how bright they all are. */
export function buildWires(name: string, wires: Wire[], bright = 1): Wires {
  const material = new ShaderMaterial({
    name: "set:wires",
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms: { ...AIR, uHead: { value: 1 }, uPower: { value: 1 }, uBright: { value: bright } },
    vertexShader: /* glsl */ `
      attribute float when;
      attribute vec3 hue;
      varying float vWhen;
      varying vec3 vHue;
      varying float vFar;
      void main() {
        vWhen = when;
        vHue = hue;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFar = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHead, uPower, uBright;
      varying float vWhen;
      varying vec3 vHue;
      varying float vFar;
      ${VEIL}
      void main() {
        float on = 1.0 - smoothstep(uHead - 0.004, uHead + 0.004, vWhen);
        // Its end burns while it is still being drawn.
        float tip = exp(-abs(uHead - vWhen) * 60.0) * step(uHead, 0.995);
        gl_FragColor = vec4(vHue * uBright * (1.0 + 1.5 * tip), on * uPower * (1.0 - veil(vFar)));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(mergeGeometries(wires.flatMap(shapes)), material);
  mesh.name = name;
  mesh.renderOrder = 2;
  mesh.visible = false;
  return {
    mesh,
    set(head, power) {
      mesh.visible = power > 0 && head > 0;
      material.uniforms.uHead.value = head;
      material.uniforms.uPower.value = power;
    },
  };
}
