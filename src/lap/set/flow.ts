import { BufferGeometry, Color, CustomBlending, DoubleSide, Float32BufferAttribute, Mesh, OneFactor, ShaderMaterial, SrcAlphaFactor, Vector2, Vector3, Vector4, ZeroFactor } from "three";
import type { Vec3 } from "../keyframes";
import { AIR, KEEP, VEIL } from "./air";
import { BODYLINES, type BodyLine } from "./bodylines";
import { TURNS } from "./wake";

/* The lap's motif: light that runs along the lines of the car's bodywork, as smoke does in a wind tunnel. It comes
   to the nose, holds to the car all the way back, and trails from its tail. What is seen is mostly what runs: bursts of
   light, each with a bright head and a long tail, over a faint line that shows the way. What is loose goes where the
   air does (wake.ts): back as the car drives, and up as it falls, when more of it tears off all along the body. How many
   there are is random (deal.ts). It belongs to the car, and goes where the car goes. */

/** How bright each family of the lines burns in a set. */
export type FlowLook = [crease: number, flank: number, waist: number, spine: number];
const FAMILY: Record<BodyLine, number> = { crease: 0, crown: 0, flank: 1, cheek: 1, waist: 2, spine: 3, shoulder: 3 };
export const FLOW_LINES = Object.keys(FAMILY) as BodyLine[];
/** Every line, on the left (even) and on the right (odd). */
export const LINES = 2 * FLOW_LINES.length;

/** Half as wide as each is, in metres. */
const THICK: Record<BodyLine, number> = { crease: 0.0046, crown: 0.0034, flank: 0.0056, cheek: 0.0038, waist: 0.006, spine: 0.0046, shoulder: 0.0036 };
/** Those that meet the nose come to it through the air, this far ahead; the others begin on the body. */
const AHEAD = 1.5;
const MEETS = new Set<BodyLine>(["crease", "flank"]);
/** How far they go on behind the car; the one down the middle of the nose ends at the cockpit. */
const BEHIND = 5;
const ENDS = new Set<BodyLine>(["crown"]);
/** Where in its tail's fan each strand goes: across, up, and how strong it is. The first is the line itself. */
const STRANDS: [across: number, up: number, power: number][] = [[0, 0, 1], [0.13, 0.06, 0.5], [-0.05, 0.12, 0.35]];
/** Where along the body, as a share of it, more of each tears off as the car falls; how far that goes, and how strong
    it is. */
const TEARS = [0.12, 0.4, 0.7];
const TORN = { long: 4.2, power: 0.8 };
/** A point every so many metres. */
const EVERY = 0.055;
/** On a light tier: fewer points, and one place each tears off. */
const LIGHT = { every: 0.12, tears: [0.4] };

/** The bursts: how far apart, in metres, and how fast they go back along the car while it stands, in metres a second.
    Long ones, and quicker, fainter ones between them, so that no two moments look the same. */
export const BURSTS = { long: { apart: 2.7, speed: 3.4 }, quick: { apart: 1.9, speed: 5.2 } };
const glsl = (v: number) => v.toFixed(3);

/** One line's whole way, front to back, on the car's left side, in still air. `strand`: which of its tail's. */
export function wayOf(name: BodyLine, strand = 0): Vec3[] {
  const body: Vec3[] = BODYLINES[name];
  const [first, last] = [body[0], body[body.length - 1]];
  const [across, up] = STRANDS[strand];
  const out: Vec3[] = [];
  if (strand === 0 && MEETS.has(name)) for (let s = AHEAD; s > 0.05; s -= 0.25) out.push([first[0] * (1 - 0.1 * s), first[1] - 0.05 * s * s, first[2] + s]);
  // A tail's strand leaves the line where the body begins to end.
  out.push(...(strand === 0 ? body : body.slice(Math.floor(body.length * 0.8))));
  if (ENDS.has(name)) return out;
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

const length = (way: Vec3[]) => way.reduce((s, p, i) => (i ? s + Math.hypot(...p.map((v, a) => v - way[i - 1][a])) : 0), 0);
/** How far along its line a strand leaves it, in metres: a burst goes on into all of them. */
function start(name: BodyLine, strand: number): number {
  if (strand === 0) return 0;
  const from = wayOf(name, strand)[0][2];
  return length(wayOf(name).filter(([, , z]) => z >= from - 1e-6));
}

/** The same way in even steps, smoothed through its points. */
function even(way: Vec3[], every: number): Vec3[] {
  const out: Vec3[] = [];
  const at = (i: number) => way[Math.min(way.length - 1, Math.max(0, i))];
  for (let i = 0; i < way.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / every));
    for (let k = 0; k < n; k++) {
      const u = k / n;
      out.push(b.map((_, x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * u + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * u * u + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * u ** 3)) as unknown as Vec3);
    }
  }
  out.push(way[way.length - 1]);
  return out;
}

export type Flow = {
  mesh: Mesh;
  /** `look`: how bright each family is. `lit`: how bright each line is (deal.ts). `power`: all of them. `run`: metres
      driven, which carry the light back. `tail`: how far from the car it is seen, in metres. `wind`: where the air goes.
      `keep`: how much of the picture's left, and of its foot, they leave to the words, 0–1. */
  set(o: { color: Vec3; look: FlowLook; lit: ArrayLike<number>; tail: number; power: number; time: number; run: number; wind: Vec3; keep?: [left: number, foot: number] }): void;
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

function geometry(light: boolean): BufferGeometry {
  const { every, tears } = light ? LIGHT : { every: EVERY, tears: TEARS };
  const [position, onward, root, about, ways, index]: number[][] = [[], [], [], [], [], []];
  /** One ribbon. `from`: where it leaves the car; `line`: which it is; `torn`: whether it is only there in a fall. */
  const ribbon = (points: Vec3[], from: Vec3, o: { line: number; family: number; power: number; thick: number; s: number; comes: number; torn: number }) => {
    const seed = (o.line * 0.618034) % 1;
    let s = o.s;
    points.forEach((p, i) => {
      const next = points[i + 1] ?? (p.map((v, a) => 2 * v - points[i - 1][a]) as unknown as Vec3);
      if (i) s += Math.hypot(...p.map((v, a) => v - points[i - 1][a]));
      const come = o.comes ? Math.min(1, (i * o.comes) / points.length) : 1;
      for (const side of [-1, 1]) {
        position.push(...p);
        onward.push(...next);
        root.push(...from);
        about.push(o.line, o.family, o.power * come, o.torn);
        ways.push(s, seed, side, o.thick);
      }
      if (i) index.push(...[-2, -1, 0, 0, -1, 1].map((k) => position.length / 3 - 2 + k));
    });
  };
  FLOW_LINES.forEach((name, n) => {
    for (const [r, side] of [[0, 1], [1, -1]]) {
      const mirror = ([x, y, z]: Vec3): Vec3 => [side * x, y, z];
      const body = BODYLINES[name] as Vec3[];
      const o = { line: 2 * n + r, family: FAMILY[name], torn: 0 };
      const last = mirror(body[body.length - 1]);
      (ENDS.has(name) ? [0] : [0, 1, 2]).forEach((strand) =>
        ribbon(even(wayOf(name, strand), every).map(mirror), last, { ...o, power: STRANDS[strand][2], thick: THICK[name] * (strand ? 0.7 : 1), s: start(name, strand), comes: strand || !MEETS.has(name) ? (strand ? 5 : 9) : 0 }),
      );
      // What tears off it as the car falls, built straight back, as all that is loose is.
      for (const share of tears) {
        const i = Math.floor(share * (body.length - 1));
        const from = mirror(body[i]);
        const count = Math.round(TORN.long / every / 1.6);
        ribbon(Array.from({ length: count + 1 }, (_, k): Vec3 => [from[0], from[1], from[2] - (k / count) * TORN.long]), from, { ...o, power: TORN.power, thick: THICK[name] * 0.85, s: length(body.slice(0, i + 1)) + (MEETS.has(name) ? AHEAD : 0), comes: 0, torn: 1 });
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setAttribute("onward", new Float32BufferAttribute(onward, 3));
  g.setAttribute("root", new Float32BufferAttribute(root, 3));
  g.setAttribute("about", new Float32BufferAttribute(about, 4));
  g.setAttribute("way", new Float32BufferAttribute(ways, 4));
  g.setIndex(index);
  return g;
}

/** `light`: whether it is for a light tier (tier.ts). */
export function buildFlow(light = false): Flow {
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
    uniforms: { ...AIR, uColor: { value: new Color() }, uLook: { value: new Vector4() }, uLit: { value: new Float32Array(LINES) }, uPower: { value: 1 }, uTime: { value: 0 }, uRun: { value: 0 }, uTail: { value: BEHIND }, uWind: { value: new Vector3(0, 0, 1) }, uKeep: { value: new Vector2() } },
    vertexShader: /* glsl */ `
      attribute vec3 onward, root;
      attribute vec4 about, way;
      uniform float uTime, uRun;
      uniform vec4 uLook;
      uniform float uLit[${LINES}];
      uniform float uTail;
      uniform vec3 uWind;
      varying float vAcross, vFar, vAlong, vPower, vSeed;
      varying vec4 vAt;
      ${BURST}
      // Where a point of it is: held by the car, or loose, and gone with the air.
      vec3 at(vec3 p, vec3 w, float s) {
        float d = max(0.0, root.z - p.z);
        vec3 q = p;
        if (d > 0.0) {
          float k = d / (d + ${glsl(TURNS)});
          q = vec3(p.xy, root.z) + (vec3(w.x, w.y, -w.z) * k - vec3(0.0, 0.0, 1.0 - k)) * d;
        }
        // It whips, more the further it is from what held it; ahead of the nose it wavers.
        float loose = 0.11 * smoothstep(0.05, 3.2, d) + 0.035 * smoothstep(2.3, 3.4, p.z);
        float beat = s * 2.6 - uTime * 7.5 + way.y * 40.0;
        float over = loose * 0.7 * (sin(beat * 0.8 + 2.1) + 0.5 * sin(beat * 1.9));
        q.x += loose * (sin(beat) + 0.5 * sin(beat * 1.7 + 1.3));
        q.y += over * abs(w.z);
        q.z += over * w.y;
        return q;
      }
      void main() {
        vAlong = way.x;
        vSeed = way.y;
        vAcross = way.z;
        vec3 w = normalize(uWind);
        float rise = smoothstep(0.2, 0.75, abs(w.y));
        float d = max(0.0, root.z - position.z);
        // Ahead of the nose it gathers out of the dark, but not in a fall; away from the car it thins into it.
        float ahead = 1.0 - smoothstep(2.1, mix(3.5, 2.3, rise), position.z);
        float behind = 1.0 - smoothstep(0.0, uTail, d);
        int line = int(about.x + 0.5);
        vPower = about.z * uLook[int(about.y + 0.5)] * uLit[line] * ahead * behind * behind * mix(1.0, rise, about.w);
        vec3 p = at(position, w, way.x);
        vec3 on = at(onward, w, way.x + distance(position, onward));
        vec4 here = modelMatrix * vec4(p, 1.0);
        vec3 along = (modelMatrix * vec4(on, 1.0)).xyz - here.xyz;
        vec3 eye = cameraPosition - here.xyz;
        vFar = length(eye);
        // It faces the camera, and swells where a burst's head is.
        float wide = way.w * (0.8 + 0.6 * fract(way.y * 5.7)) * (0.75 + 1.7 * bursts(way.x, way.y));
        here.xyz += normalize(cross(along, eye) + vec3(1e-7, 0.0, 0.0)) * way.z * max(wide, vFar * 0.0009);
        gl_Position = vAt = projectionMatrix * viewMatrix * here;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime, uPower, uRun;
      varying float vAcross, vFar, vAlong, vPower, vSeed;
      varying vec4 vAt;
      ${VEIL}
      ${KEEP}
      ${BURST}
      void main() {
        float face = sqrt(max(0.0, 1.0 - vAcross * vAcross));
        float burst = bursts(vAlong, vSeed);
        // White-hot in a head's middle.
        vec3 c = mix(uColor, vec3(dot(uColor, vec3(0.6))) + uColor, face * face * face * (0.2 + 0.6 * burst));
        // One that passes right by the lens would be a bar across the picture.
        float near = smoothstep(0.12, 0.7, vFar);
        gl_FragColor = vec4(c * face * (0.3 + 4.2 * burst) * uPower, clamp(vPower, 0.0, 1.0) * near * keep(vAt) * (1.0 - veil(vFar)));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry(light), material);
  mesh.name = "flow";
  // Over the car, as light is.
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  const u = material.uniforms;
  return {
    mesh,
    set({ color, look, lit, tail, power, time, run, wind, keep = [0, 0] }) {
      mesh.visible = power > 0.001 && look.some((v) => v > 0.001);
      u.uColor.value.setRGB(...color);
      u.uLook.value.set(...look);
      (u.uLit.value as Float32Array).set(lit);
      u.uPower.value = power;
      u.uTail.value = tail;
      u.uWind.value.set(...wind);
      u.uTime.value = time;
      u.uRun.value = run;
      u.uKeep.value.set(...keep);
    },
  };
}
