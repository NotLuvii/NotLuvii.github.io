import { BoxGeometry, BufferAttribute, type BufferGeometry, CircleGeometry, CustomBlending, CylinderGeometry, DoubleSide, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, RingGeometry, ShaderMaterial, SrcAlphaFactor, Vector3, ZeroFactor } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "../keyframes";
import { AIR, KEEP, VEIL } from "./air";

/* What the projects' places (places.ts) are made of: plain shapes, all of a place's in one mesh. They are lit as the
   car's light would light them, strongest near it, and by one lamp of the place's own; what gives light itself has a
   `glow`. */

export type Look = {
  /** How much of the light that falls on it it gives back, by colour. */
  skin?: Vec3 | number;
  /** The light it gives itself. */
  glow?: Vec3;
  /** When it lights up: with the project's own drawing, once that has got this far (above 0); or on and off, each in
      its own time (below 0). */
  when?: number;
  /** It goes by along the x axis: about where, and how fast, in metres a second. */
  goes?: { from: number; speed: number };
};
const UP = new Vector3(0, 1, 0);

export class Kit {
  private readonly parts: BufferGeometry[] = [];
  private now = new Matrix4();

  /** What `make` adds stands at `at`, turned `turn` about the upright. */
  in(at: Vec3, turn: number, make: () => void): void {
    const was = this.now;
    this.now = was.clone().multiply(new Matrix4().makeRotationY(turn).setPosition(...at));
    make();
    this.now = was;
  }

  add(g: BufferGeometry, { skin = 0.12, glow = [0, 0, 0], when = 0, goes }: Look): void {
    const n = g.getAttribute("position").count;
    const fill = (size: number, v: number[]) => new BufferAttribute(new Float32Array(n * size).map((_, i) => v[i % size]), size);
    g.deleteAttribute("uv");
    g.setAttribute("skin", fill(3, typeof skin === "number" ? [skin, skin, skin] : [...skin]));
    g.setAttribute("glow", fill(3, [...glow]));
    g.setAttribute("does", fill(3, [when, goes?.from ?? 0, goes?.speed ?? 0]));
    this.parts.push(g.applyMatrix4(this.now));
  }

  box(size: Vec3, at: Vec3, look: Look, turn = 0): void {
    this.add(new BoxGeometry(...size).rotateY(turn).translate(...at), look);
  }
  pole(from: Vec3, to: Vec3, r: number, look: Look, sides = 6): void {
    const a = new Vector3(...from);
    const d = new Vector3(...to).sub(a);
    const l = d.length();
    this.add(new CylinderGeometry(r, r, l, sides, 1, true).applyQuaternion(new Quaternion().setFromUnitVectors(UP, d.normalize())).translate(...a.addScaledVector(d, l / 2).toArray()), look);
  }
  /** Flat, facing +z. */
  pane(w: number, h: number, at: Vec3, look: Look): void {
    this.add(new PlaneGeometry(w, h).translate(...at), look);
  }
  disc(r: number, at: Vec3, look: Look, sides = 14): void {
    this.add(new CircleGeometry(r, sides).translate(...at), look);
  }
  ring(inner: number, outer: number, at: Vec3, look: Look, sides = 32): void {
    this.add(new RingGeometry(inner, outer, sides).translate(...at), look);
  }

  mesh(name: string, material: ShaderMaterial): Mesh {
    const m = new Mesh(mergeGeometries(this.parts), material);
    m.name = name;
    // After the floor, which it stands on, and before all that is light only.
    m.renderOrder = -0.5;
    return m;
  }
}

/** How far a thing that goes by goes before it comes again, in metres. */
const LAP = 56;

/** `lamp`: the place's own, where and how bright. */
export function placeMaterial(hue: Vec3, lamp: { at: Vec3; color: Vec3 }): ShaderMaterial {
  return new ShaderMaterial({
    name: "set:place",
    side: DoubleSide,
    forceSinglePass: true,
    transparent: true,
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms: { ...AIR, uHue: { value: new Vector3(...hue) }, uLamp: { value: new Vector3(...lamp.at) }, uLampColor: { value: new Vector3(...lamp.color) }, uSolid: { value: 0 }, uTime: { value: 0 }, uHead: { value: 0 }, uCross: { value: 1 }, uKeep: { value: [0, 0] } },
    vertexShader: /* glsl */ `
      attribute vec3 skin, glow, does;
      uniform float uTime, uHead, uCross;
      varying vec3 vSkin, vGlow, vAt, vN;
      varying vec4 vClip;
      varying float vFar, vThere;
      void main() {
        vec3 p = position;
        // A thing that goes by comes round again out of the dark.
        if (does.z != 0.0) p.x += mod(does.y + does.z * uTime + ${LAP / 2}.0, ${LAP}.0) - ${LAP / 2}.0;
        float lit = does.x > 0.0 ? mix(0.1, 1.0, smoothstep(does.x - 0.02, does.x + 0.02, uHead)) : does.x < 0.0 ? smoothstep(0.86, 1.0, sin(uTime * (0.9 - does.x) + does.x * 91.0)) : 1.0;
        vThere = does.z != 0.0 ? uCross : 1.0;
        vSkin = skin;
        vGlow = glow * lit;
        vAt = p;
        vN = normal;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFar = length(mv.xyz);
        gl_Position = vClip = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHue, uLamp, uLampColor;
      uniform float uSolid;
      varying vec3 vSkin, vGlow, vAt, vN;
      varying vec4 vClip;
      varying float vFar, vThere;
      ${VEIL}
      ${KEEP}
      vec3 from(vec3 at, vec3 n) { vec3 d = at - vAt; float r = dot(d, d); return vec3((0.25 + 0.75 * max(dot(n, d) / sqrt(r), 0.0)) / (5.0 + r)); }
      void main() {
        vec3 n = normalize(gl_FrontFacing ? vN : -vN);
        vec3 c = vSkin * (from(vec3(0.0, 0.8, 0.0), n) * (uHue * 30.0 + 2.5) + from(uLamp, n) * uLampColor);
        c += vGlow * mix(1.0, keep(vClip), 0.85);
        gl_FragColor = vec4(c, uSolid * vThere * (1.0 - veil(vFar)));
        #include <colorspace_fragment>
      }`,
  });
}

/** Small screens that all show one picture: dark until there is one. */
export function monitorMaterial(of: ShaderMaterial): ShaderMaterial {
  return new ShaderMaterial({
    name: "set:monitors",
    transparent: true,
    uniforms: { ...AIR, map: { value: null }, uBright: { value: 0 }, uSolid: of.uniforms.uSolid, uKeep: of.uniforms.uKeep },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 vClip;
      varying float vFar;
      void main() {
        vUv = vec2(uv.x, 1.0 - uv.y);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFar = length(mv.xyz);
        gl_Position = vClip = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform float uBright, uSolid;
      varying vec2 vUv;
      varying vec4 vClip;
      varying float vFar;
      ${VEIL}
      ${KEEP}
      void main() {
        gl_FragColor = vec4(texture2D(map, vUv).rgb * uBright * mix(1.0, keep(vClip), 0.85), uSolid * (1.0 - veil(vFar)));
        #include <colorspace_fragment>
      }`,
  });
}
