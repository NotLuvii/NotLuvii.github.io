import { BufferAttribute, BufferGeometry, Color, CustomBlending, Group, OneFactor, Points, ShaderMaterial, SrcAlphaFactor, Vector2, Vector3, ZeroFactor } from "three";
import type { Vec3 } from "../keyframes";
import { AIR, KEEP } from "./air";
import type { Beam } from "../look/smoke";
import { SCATTER, SCATTERS } from "./scatter";

/* What is in the air of a section, each its own: embers over the grid, brake dust, the smoke lines of a wind tunnel,
   rain. Boxes of points travel with the camera and wrap round: a few large ones right by the lens, all out of focus, a
   small box about it, and a large one that reaches back into the dark, so that there is a distance to look into. */

/** The boxes: how wide each is (m), how large its points are (m), and how many it has. */
export const MOTES = [
  { box: 6, size: [0.03, 0.075], full: 12, light: 4 },
  { box: 9, size: [0.004, 0.014], full: 90, light: 32 },
  { box: 26, size: [0.014, 0.05], full: 800, light: 110 },
] as const;

export type Air = {
  color: Vec3;
  amount: number;
  /** How fast it falls, or rises where that is below 0, and how fast it goes back along the car (m/s). */
  fall: number;
  wind: number;
  /** How far it wanders (m), and how much it flickers, 0–1. */
  sway: number;
  flicker: number;
};

/** How far the air has gone, down and back. Added up as it goes, so that a change of speed never moves what is there. */
export function createDrift() {
  const gone: [down: number, back: number] = [0, 0];
  return {
    gone,
    step(a: Pick<Air, "fall" | "wind">, dt: number) {
      gone[0] += a.fall * dt;
      gone[1] += a.wind * dt;
    },
    /** Where it is `time` seconds in, for a picture that stands still. */
    put(a: Pick<Air, "fall" | "wind">, time: number) {
      gone[0] = a.fall * time;
      gone[1] = a.wind * time;
    },
  };
}

/** The same scatter every time: a small generator of its own, so two visits (and two tests) match. */
function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/** How long the picture is exposed for: what goes fast is drawn as long as the way it goes in that time (s). */
const SHUTTER = 0.045;

export type Dust = {
  group: Group;
  /** `dt` undefined: the clock stands at `time`. `gust`: more wind (m/s). `ground`: how much of a floor there is, 0–1, under which none is seen. `keep`: see air.ts. */
  set(o: Air & { time: number; dt: number | undefined; camera: Vec3; height: number; run: number; gust: number; ground: number; keep: readonly [number, number]; /** The section's lamp, in whose light it is seen. */ beam: Beam }): void;
};

export function buildDust(light: boolean): Dust {
  const next = random(7);
  const group = new Group();
  group.name = "dust";
  const drift = createDrift();
  const uniforms = {
    uColor: { value: new Color() }, uAmount: { value: 0.5 }, uGone: { value: new Vector2() }, uSpeed: { value: new Vector2() }, uSway: { value: 0 }, uFlicker: { value: 0 },
    uGround: { value: 1 }, uBack: AIR.uBack, uRun: { value: 0 }, uTime: { value: 0 }, uEye: { value: new Vector3() }, uHeight: { value: 900 }, uKeep: { value: new Vector2() }, uLampAt: { value: new Vector3() }, uLampWay: { value: new Vector3() }, uLampWide: { value: 0.2 },
  };
  for (const { box, size, ...count } of MOTES) {
    const n = light ? count.light : count.full;
    const at = new Float32Array(n * 3);
    const kind = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      at.set([next() * box, next() * box, next() * box], i * 3);
      kind[i] = next();
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(at, 3));
    geometry.setAttribute("kind", new BufferAttribute(kind, 1));
    const far = box > 20;
    // Right by the lens there is nothing sharp: discs of light, all as wide as they are out of focus.
    const by = box < 8;
    const material = new ShaderMaterial({
      name: "set:dust",
      transparent: true,
      depthWrite: false,
      // Added to the picture, but not to its alpha.
      blending: CustomBlending,
      blendSrc: SrcAlphaFactor,
      blendDst: OneFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
      uniforms: { ...uniforms, ...SCATTER, uBox: { value: box }, uSize: { value: new Vector2(...size) }, uGlow: { value: far ? 2.2 : by ? 2.4 : 1 }, uDisc: { value: by ? 1 : 0 }, uSeen: { value: far ? new Vector2(2.2, 4.5) : by ? new Vector2(0.7, 1.4) : new Vector2(0.12, 0.5) } },
      vertexShader: /* glsl */ `
        attribute float kind;
        uniform float uTime, uHeight, uRun, uGround, uSway, uFlicker, uBox, uGlow, uDisc, uBack;
        uniform vec2 uGone, uSpeed, uSize, uSeen;
        uniform vec3 uEye, uLampAt, uLampWay;
        uniform float uLampWide;
        varying float vLight, vSoft, vWhite;
        varying vec3 vWay;
        ${KEEP}
        ${SCATTERS}
        void main() {
          vec3 p = position;
          float own = 0.6 + kind * 0.8;
          // It hangs over the road, which runs under the car, in the air that goes back along it.
          p.z -= uRun + uGone.y * own;
          p.y -= uGone.x * own;
          p += vec3(sin(uTime * 0.21 + kind * 40.0), sin(uTime * 0.17 + kind * 71.0), cos(uTime * 0.19 + kind * 23.0)) * uSway;
          p = mod(p - uEye + 0.5 * uBox, uBox) - 0.5 * uBox + uEye;
          p = blasted(p, kind);
          // It is seen in the lamp's light, and hardly out of it.
          vec3 lamp = p - uLampAt;
          float along = max(dot(lamp, uLampWay), 0.1);
          float aside = (dot(lamp, lamp) - along * along) / (along * along * uLampWide * uLampWide);
          float lit = 0.06 + 1.3 * exp(-aside * 0.7);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float scale = projectionMatrix[1][1] * uHeight * 0.5 / max(-mv.z, 0.01);
          // From where the camera would usually be (air.ts).
          float d = max(-mv.z - uBack, 0.01);
          float size = mix(uSize.x, uSize.y, kind * kind * kind);
          // Out of focus near the lens: bigger and thinner.
          float blur = mix(clamp(0.5 / d, 0.0, 1.2) * 0.022, size, uDisc);
          size = mix(size, 0.004, uDisc);
          float wide = max((size + blur) * scale, 1.4);
          gl_Position = projectionMatrix * mv;
          vec4 held = gl_Position;
          // What goes fast is as long as the way it goes while the picture is taken.
          vec4 before = projectionMatrix * (modelViewMatrix * vec4(p + vec3(0.0, uSpeed.x, uSpeed.y) * own * ${SHUTTER}, 1.0));
          vec2 way = (held.xy / held.w - before.xy / before.w) * 0.5 * uHeight * vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.0);
          float len = before.w > 0.05 ? min(length(way), 90.0) : 0.0;
          gl_PointSize = min(wide + len, 110.0);
          gl_Position = scattered(held, kind);
          vWay = vec3(len > 0.01 ? way / max(length(way), 1e-3) : vec2(1.0, 0.0), wide / (wide + len));
          // A fast one is a line of light, not a disc drawn out.
          vSoft = blur / (size + blur) * (1.0 - clamp(len / wide, 0.0, 1.0));
          vWhite = step(0.72, fract(kind * 7.3));
          float flick = 1.0 - uFlicker * (0.5 + 0.5 * sin(uTime * (1.6 + 3.0 * fract(kind * 31.0)) + kind * 90.0));
          vLight = lit * uGlow * smoothstep(uSeen.x, uSeen.y, d) * (1.0 - smoothstep(0.34 * uBox, 0.49 * uBox, d)) * mix(1.0, 0.16, blur / (size + blur))
            * (0.4 + 0.6 * fract(kind * 13.7)) * flick * mix(1.0, 0.45, clamp(len / (wide * 6.0), 0.0, 1.0)) * max(step(0.02, p.y), 1.0 - uGround) * keep(gl_Position);
          if (vLight < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uAmount;
        varying float vLight, vSoft, vWhite;
        varying vec3 vWay;
        void main() {
          vec2 q = (gl_PointCoord - 0.5) * vec2(2.0, -2.0);
          // How far from the middle of the line it is drawn as: a point, where it hardly moves.
          float along = clamp(dot(q, vWay.xy), vWay.z - 1.0, 1.0 - vWay.z);
          float r = length(q - vWay.xy * along) / vWay.z;
          float disc = 1.0 - smoothstep(0.8, 1.0, r);
          float spot = exp(-r * r * 4.0);
          // The hottest are nearly white.
          vec3 c = mix(uColor, vec3(dot(uColor, vec3(0.34))) * 1.6 + uColor * 0.4, vWhite * 0.7);
          gl_FragColor = vec4(c * mix(spot, disc * (0.75 + 0.5 * r * r), vSoft), vLight * uAmount);
          #include <colorspace_fragment>
        }`,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 3;
    group.add(points);
  }
  const u = uniforms;
  return {
    group,
    set(o) {
      const air = { fall: o.fall, wind: o.wind + o.gust };
      if (o.dt === undefined) drift.put(air, o.time);
      else drift.step(air, o.dt);
      group.visible = o.amount > 0.001;
      u.uColor.value.setRGB(...o.color);
      u.uAmount.value = o.amount;
      u.uGone.value.set(...drift.gone);
      u.uSpeed.value.set(air.fall, air.wind);
      u.uSway.value = o.sway;
      u.uFlicker.value = o.flicker;
      u.uRun.value = o.run;
      u.uGround.value = o.ground;
      u.uTime.value = o.time;
      u.uEye.value.set(...o.camera);
      u.uHeight.value = o.height;
      u.uKeep.value.set(...o.keep);
      u.uLampAt.value.set(...o.beam.at);
      u.uLampWay.value.set(o.beam.to[0] - o.beam.at[0], o.beam.to[1] - o.beam.at[1], o.beam.to[2] - o.beam.at[2]).normalize();
      u.uLampWide.value = o.beam.wide;
    },
  };
}
