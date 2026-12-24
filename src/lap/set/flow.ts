import { CatmullRomCurve3, Color, CustomBlending, DoubleSide, Float32BufferAttribute, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, TubeGeometry, Vector3, Vector4, ZeroFactor } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "../keyframes";
import { AIR, VEIL } from "./air";
import { BODYLINES, type BodyLine } from "./bodylines";

/* The lap's motif: light that runs along the lines of the car's bodywork, as smoke does in a wind tunnel. It comes
   to the nose, holds to the car all the way back, and parts behind the tail. What is seen is mostly what runs: bursts of
   light, each with a bright head and a long tail, over a faint line that shows the way. Off the car, where nothing
   holds them, the lines whip as well. It belongs to the car, and goes where the car goes. */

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

/** The bursts: how far apart, in metres, and how fast they go back along the car while it stands, in metres a second.
    Long ones, and quicker, fainter ones between them, so that no two moments look the same. */
export const BURSTS = { long: { apart: 2.7, speed: 3.4 }, quick: { apart: 1.9, speed: 5.2 } };
const glsl = (v: number) => v.toFixed(3);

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

/** How far along its line a strand leaves it, in metres: a burst goes on into all of them. */
function start(name: BodyLine, strand: number): number {
  if (strand === 0) return 0;
  const [whole, own] = [wayOf(name), wayOf(name, strand)];
  let s = 0;
  for (let i = 1; i < whole.length && whole[i - 1][2] > own[0][2] + 1e-6; i++) s += Math.hypot(...whole[i].map((v, a) => v - whole[i - 1][a]));
  return s;
}

export type Flow = {
  mesh: Mesh;
  /** `look`: how bright each line is. `power`: all of them. `run`: metres driven, which carry the light back. `tail`: how
      far behind the car it is seen, in metres. */
  set(o: { color: Vec3; look: FlowLook; tail: number; power: number; time: number; run: number }): void;
};

/** How bright the bursts are `s` metres along a line, 0–1. Each climbs to its head, which goes first. */
const BURST = /* glsl */ `
  float burst(float s, float apart, float speed, float seed) {
    float x = fract((s - speed * uTime - uRun) / apart + seed);
    return pow(x, 5.0) * smoothstep(1.0, 0.94, x);
  }
  float bursts(float s, float seed) {
    return min(1.0, burst(s, ${glsl(BURSTS.long.apart)}, ${glsl(BURSTS.long.speed)}, seed) + 0.45 * burst(s, ${glsl(BURSTS.quick.apart)}, ${glsl(BURSTS.quick.speed)}, seed * 7.3));
  }`;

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
      attribute vec2 way;
      attribute vec3 middle;
      uniform float uTime, uRun;
      uniform vec4 uLook;
      uniform float uTail;
      varying float vFace, vFar, vAlong, vPower, vSeed;
      ${BURST}
      void main() {
        vAlong = way.x;
        vSeed = way.y;
        // Ahead of the nose it gathers out of the dark; behind the tail it thins into it.
        float ahead = 1.0 - smoothstep(2.1, 3.5, position.z);
        float behind = 1.0 - smoothstep(0.0, uTail, -1.9 - position.z);
        vec4 mine = vec4(equal(vec4(line.x), vec4(0.0, 1.0, 2.0, 3.0)));
        vPower = line.y * dot(mine, uLook) * ahead * behind * behind * line.z;
        // It swells where a burst's head is.
        vec3 p = middle + (position - middle) * (0.75 + 1.5 * bursts(way.x, way.y));
        // Behind the tail it whips, more the further it is from what held it; ahead of the nose it wavers.
        float loose = 0.11 * smoothstep(0.1, 3.2, -1.95 - p.z) + 0.035 * smoothstep(2.3, 3.4, p.z);
        float beat = way.x * 2.6 - uTime * 7.5 + way.y * 40.0;
        p.x += loose * (sin(beat) + 0.5 * sin(beat * 1.7 + 1.3));
        p.y += loose * 0.7 * (sin(beat * 0.8 + 2.1) + 0.5 * sin(beat * 1.9));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
        vFar = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime, uPower, uRun;
      varying float vFace, vFar, vAlong, vPower, vSeed;
      ${VEIL}
      ${BURST}
      void main() {
        float face = clamp(vFace, 0.0, 1.0);
        float burst = bursts(vAlong, vSeed);
        // White-hot in a head's middle.
        vec3 c = mix(uColor, vec3(dot(uColor, vec3(0.6))) + uColor, pow(face, 3.0) * (0.2 + 0.6 * burst));
        // One that passes right by the lens would be a bar across the picture.
        float near = smoothstep(0.12, 0.7, vFar);
        gl_FragColor = vec4(c * pow(face, 1.3) * (0.3 + 4.2 * burst) * uPower, clamp(vPower, 0.0, 1.0) * near * (1.0 - veil(vFar)));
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
        // Each point knows which line it is, its strength, and how it comes on where it begins on the body.
        const about: number[] = [];
        // How far along it each point is, whose burst it is, and the middle of the tube there.
        const ways: number[] = [];
        const middles: number[] = [];
        const long = curve.getLength();
        const seed = ((n * 2 + (side > 0 ? 0 : 1)) * 0.618034) % 1;
        const count = tube.getAttribute("position").count;
        for (let i = 0; i < count; i++) {
          const along = Math.floor(i / 6) / segments;
          ways.push(start(name, strand) + along * long, seed);
          const m = curve.getPointAt(Math.min(1, along));
          middles.push(m.x, m.y, m.z);
          about.push(n, power, strand || n > 1 ? Math.min(1, along * (strand ? 5 : 9)) : 1);
        }
        tube.setAttribute("line", new Float32BufferAttribute(about, 3));
        tube.setAttribute("way", new Float32BufferAttribute(ways, 2));
        tube.setAttribute("middle", new Float32BufferAttribute(middles, 3));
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
