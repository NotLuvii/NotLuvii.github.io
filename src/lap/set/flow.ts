import { CatmullRomCurve3, Color, CustomBlending, DoubleSide, Float32BufferAttribute, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, TubeGeometry, Vector3, Vector4, ZeroFactor } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "../keyframes";
import { AIR, VEIL } from "./air";
import { BODYLINES, type BodyLine } from "./bodylines";

/* The lap's motif: light that runs along the lines of the car's bodywork, as smoke does in a wind tunnel. It comes
   to the nose, holds to the car all the way back, and parts behind the tail. It belongs to the car, and goes where
   the car goes. */

/** How bright each of the lines burns in a set. */
export type FlowLook = [crease: number, flank: number, waist: number, spine: number];
export const FLOW_LINES: BodyLine[] = ["crease", "flank", "waist", "spine"];

/** How thick each is, in metres. */
const THICK: Record<BodyLine, number> = { crease: 0.0042, flank: 0.0052, waist: 0.0056, spine: 0.0042 };
/** Those that meet the nose come to it through the air, this far ahead; the others begin on the body. */
const AHEAD = 1.5;
/** How far they go on behind the car. */
const BEHIND = 5;
/** Where in its tail's fan each strand goes: across, up, and how strong it is. The first is the line itself. */
const STRANDS: [across: number, up: number, power: number][] = [[0, 0, 1], [0.13, 0.06, 0.5], [-0.05, 0.12, 0.35]];

/** One line's whole way, front to back, on the car's left side. `strand`: which of its tail's. */
export function wayOf(name: BodyLine, strand = 0): Vec3[] {
  const body: Vec3[] = BODYLINES[name];
  const [first, last] = [body[0], body[body.length - 1]];
  const [across, up] = STRANDS[strand];
  const out: Vec3[] = [];
  if (strand === 0 && (name === "crease" || name === "flank")) for (let s = AHEAD; s > 0.05; s -= 0.25) out.push([first[0] * (1 - 0.1 * s), first[1] - 0.05 * s * s, first[2] + s]);
  // A tail's strand leaves the line where the body begins to end.
  out.push(...(strand === 0 ? body : body.slice(Math.floor(body.length * 0.8))));
  // On from where the body points, then slowly outward and up, as a wake goes.
  const before = body[body.length - 6];
  const slope = [0, 1].map((a) => Math.max(-0.3, Math.min(0.3, (last[a] - before[a]) / (before[2] - last[2]))));
  for (let s = 0.25; s <= BEHIND; s += 0.25) {
    const turn = 0.35 * (1 - Math.exp(-s / 0.35));
    const open = s * s * 0.045;
    out.push([Math.max(0.012, last[0] + slope[0] * turn + open * (0.6 + 4 * across) + across * s * 0.5), Math.max(0.05, last[1] + slope[1] * turn + open * 0.25 + up * s), last[2] - s]);
  }
  return out;
}

export type Flow = {
  mesh: Mesh;
  /** `look`: how bright each line is. `power`: all of them. `run`: metres driven, which carry the light back. `tail`: how
      far behind the car it is seen, in metres. */
  set(o: { color: Vec3; look: FlowLook; tail: number; power: number; time: number; run: number }): void;
};

export function buildFlow(): Flow {
  const material = new ShaderMaterial({
    name: "set:flow",
    transparent: true,
    depthWrite: false,
    // Added to the picture, but not to its alpha.
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    side: DoubleSide,
    uniforms: { ...AIR, uColor: { value: new Color() }, uLook: { value: new Vector4() }, uPower: { value: 1 }, uTime: { value: 0 }, uRun: { value: 0 }, uTail: { value: BEHIND } },
    vertexShader: /* glsl */ `
      attribute vec3 line;
      uniform vec4 uLook;
      uniform float uTail;
      varying float vFace, vFar, vAlong, vPower, vPhase;
      void main() {
        vAlong = position.z;
        vPhase = line.x * 2.3;
        // Ahead of the nose it gathers out of the dark; behind the tail it thins into it.
        float ahead = 1.0 - smoothstep(2.1, 3.5, position.z);
        float behind = 1.0 - smoothstep(0.0, uTail, -1.9 - position.z);
        vec4 mine = vec4(equal(vec4(line.x), vec4(0.0, 1.0, 2.0, 3.0)));
        vPower = line.y * dot(mine, uLook) * ahead * behind * behind * line.z;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        vFar = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime, uPower, uRun;
      varying float vFace, vFar, vAlong, vPower, vPhase;
      ${VEIL}
      void main() {
        float face = clamp(vFace, 0.0, 1.0);
        // Long soft swells of light, going back along the car.
        float swell = 0.5 + 0.5 * cos(vAlong * 1.7 + uTime * 0.9 + uRun * 0.35 + vPhase);
        swell *= swell * swell;
        vec3 c = mix(uColor, vec3(dot(uColor, vec3(0.6))) + uColor, pow(face, 5.0) * 0.5);
        // One that passes right by the lens would be a bar across the picture.
        float near = smoothstep(0.12, 0.7, vFar);
        gl_FragColor = vec4(c * pow(face, 1.3) * (0.7 + 1.9 * swell) * uPower, clamp(vPower, 0.0, 1.0) * near * (1.0 - veil(vFar)));
        #include <colorspace_fragment>
      }`,
  });
  const tubes = FLOW_LINES.flatMap((name, n) =>
    STRANDS.flatMap(([, , power], strand) =>
      [1, -1].map((side) => {
        const way = wayOf(name, strand);
        const curve = new CatmullRomCurve3(way.map(([x, y, z]) => new Vector3(side * x, y, z)), false, "centripetal");
        const segments = Math.round(curve.getLength() * 22);
        const tube = new TubeGeometry(curve, segments, THICK[name] * (strand ? 0.7 : 1), 5, false);
        // Each knows which line it is, its strength, and how it comes on where it begins on the body.
        const about: number[] = [];
        const count = tube.getAttribute("position").count;
        for (let i = 0; i < count; i++) {
          const along = Math.floor(i / 6) / segments;
          about.push(n, power, strand || n > 1 ? Math.min(1, along * (strand ? 5 : 9)) : 1);
        }
        tube.setAttribute("line", new Float32BufferAttribute(about, 3));
        return tube;
      }),
    ),
  );
  const mesh = new Mesh(mergeGeometries(tubes), material);
  mesh.name = "flow";
  // Over the car, as light is.
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  const u = material.uniforms;
  return {
    mesh,
    set({ color, look, tail, power, time, run }) {
      mesh.visible = power > 0.001 && look.some((v) => v > 0.001);
      u.uColor.value.setRGB(...color);
      u.uLook.value.set(...look);
      u.uPower.value = power;
      u.uTail.value = tail;
      u.uTime.value = time;
      u.uRun.value = run;
    },
  };
}
