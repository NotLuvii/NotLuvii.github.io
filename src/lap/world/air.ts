import { Color, DoubleSide, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Material } from "three";

/* The lap's air: low mist drifting over the ground, and the odd failing floodlight. With the dust in the
   floodlights (dressing.ts) and the clouds over the stars (surface.ts), it is what moves when the reader
   doesn't: all of it runs on the ambient clock, and each chapter's mood sets how much of it there is. */

/** Value noise and fbm, shared by every shader that moves with the air. */
export const NOISE_GLSL = /* glsl */ `
  // A hash with no sine (Dave Hoskins' hash12): cheap on every GPU, and on software renderers.
  float airHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float airNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(airHash(i), airHash(i + vec2(1.0, 0.0)), f.x), mix(airHash(i + vec2(0.0, 1.0)), airHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // Fractal noise of 1–5 octaves: each octave halves the last's weight (5 sum to about 0.97).
  float airFbm(vec2 p, int octaves) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      if (i >= octaves) break;
      s += a * airNoise(p);
      p = p * 2.03 + 17.1;
      a *= 0.5;
    }
    return s;
  }`;

/* The flicker. A lamp whose hash passes FAULTY is failing: mostly on, it dips towards MIN_FLICKER now and
   then, at its own rhythm. The same arithmetic runs on the GPU (FLICKER_GLSL), per instance. */
const FAULTY = 0.88;
const MIN_FLICKER = 0.35;
const hash1 = (x: number) => {
  const s = Math.sin(x * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};
const noise1 = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash1(i) * (1 - u) + hash1(i + 1) * u;
};
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How bright floodlight `id` is at `time` (s), 0.35–1: 1 for all but the failing ones. */
export function flicker(id: number, time: number): number {
  const h = hash1(id + 0.5);
  if (h < FAULTY) return 1;
  const dip = smoothstep(0.55, 0.75, noise1(time * 3 + h * 100));
  return 1 - (1 - MIN_FLICKER) * dip;
}

export const FLICKER_GLSL = /* glsl */ `
  uniform float uTime;
  varying float vFlicker;
  float flHash(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
  float flNoise(float x) {
    float i = floor(x);
    float f = fract(x);
    float u = f * f * (3.0 - 2.0 * f);
    return mix(flHash(i), flHash(i + 1.0), u);
  }
  float flicker(float id, float t) {
    float h = flHash(id + 0.5);
    if (h < ${FAULTY.toFixed(2)}) return 1.0;
    return 1.0 - ${(1 - MIN_FLICKER).toFixed(2)} * smoothstep(0.55, 0.75, flNoise(t * 3.0 + h * 100.0));
  }`;

/** Makes an instanced material's light flicker per instance (its emissive for a lit material, its colour
    for an unlit one). Its uniforms are on `userData.uniforms`; the mood sets `uTime`. */
export function flickering(material: Material, what: "emissive" | "color"): void {
  const uniforms = { uTime: { value: 0 } };
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${FLICKER_GLSL}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vFlicker = flicker(float(gl_InstanceID), uTime);");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFlicker;");
    shader.fragmentShader =
      what === "emissive"
        ? shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vFlicker;")
        : shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.rgb *= vFlicker;");
  };
  material.customProgramCacheKey = () => `flicker-${what}`;
}

/** The mist's layers, in metres above the ground. */
export const MIST_HEIGHTS = [0.3, 0.8, 1.5] as const;
/** The mist's reach from the camera, in metres: past the farthest fog. */
const MIST_SIZE = 520;
/** How opaque the mist is at its thickest, at mist 1. */
const MIST_ALPHA = 0.26;

/** Three sheets of drifting fbm just off the ground, centred under the camera (World moves the group),
    faded near the camera and into the fog; their colour is the fog's, lifted by the lamps. */
export function buildMist(): Group {
  const group = new Group();
  group.name = "mist";
  const geometry = new PlaneGeometry(MIST_SIZE, MIST_SIZE).rotateX(-Math.PI / 2);
  MIST_HEIGHTS.forEach((h, i) => {
    const material = new ShaderMaterial({
      name: "air:mist",
      uniforms: {
        uTime: { value: 0 },
        uMist: { value: 0 },
        uColor: { value: new Color() },
        uCamera: { value: new Vector3() },
        uFar: { value: 240 },
        uLayer: { value: i },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uMist;
        uniform vec3 uColor;
        uniform vec3 uCamera;
        uniform float uFar;
        uniform float uLayer;
        varying vec3 vWorld;
        ${NOISE_GLSL}
        void main() {
          vec2 drift = vec2(uTime * 0.6, uTime * 0.23) * (1.0 + 0.3 * uLayer);
          float n = airFbm((vWorld.xz + drift) * 0.045 + uLayer * 7.3, 3);
          float d = distance(vWorld.xz, uCamera.xz);
          float fade = smoothstep(3.0, 16.0, d) * (1.0 - smoothstep(uFar * 0.55, uFar, d));
          float a = uMist * ${MIST_ALPHA.toFixed(2)} * smoothstep(0.42, 0.78, n) * fade;
          if (a < 0.002) discard;
          gl_FragColor = vec4(uColor, a);
        }`,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    const layer = new Mesh(geometry, material);
    layer.name = `mist-${i}`;
    layer.position.y = h;
    layer.frustumCulled = false;
    group.add(layer);
  });
  return group;
}

/** Sets the mist to a mood: how thick, its colour (the fog's, lifted, and a little of the lamps'), how far
    the fog reaches, and the clock. */
export function moodMist(mist: Group, o: { mist: number; fog: readonly [number, number, number]; far: number; lamp: readonly [number, number, number]; time: number }): void {
  for (const layer of mist.children) {
    const u = ((layer as Mesh).material as ShaderMaterial).uniforms;
    u.uTime.value = o.time;
    u.uMist.value = o.mist;
    u.uFar.value = o.far;
    u.uColor.value.setRGB(o.fog[0] * 2.6 + o.lamp[0] * 0.04, o.fog[1] * 2.6 + o.lamp[1] * 0.04, o.fog[2] * 2.6 + o.lamp[2] * 0.04);
  }
}

/** Centres the mist under the camera. */
export function followMist(mist: Group, camera: readonly [number, number, number]): void {
  mist.position.set(camera[0], 0, camera[2]);
  for (const layer of mist.children) ((layer as Mesh).material as ShaderMaterial).uniforms.uCamera.value.set(...camera);
}
