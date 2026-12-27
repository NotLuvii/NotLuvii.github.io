import {
  Color, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, type Scene, type Texture,
  Vector3, type WebGLRenderer, WebGLRenderTarget,
} from "three";
import type { Vec3 } from "../keyframes";
import type { Tier } from "../tier";

/* The ground: wet asphalt that really mirrors what stands on it. The scene is drawn once more from under
   the floor into a small picture, and the floor shows it, sharp in the puddles and smeared by the grain
   between them. It thins out into the dark a few metres on, so it has no far edge. */

/** The ground's side, in metres. */
const SIDE = 90;
/** The mirror's size against the frame, by tier. */
const MIRROR: Record<Tier, number> = { min: 0.25, low: 0.25, lean: 0.5, med: 0.5, high: 0.5 };

export type FloorLook = { color: [number, number, number]; wet: number; shine: number; fade: [number, number] };
export type Floor = {
  mesh: Mesh;
  /** The asphalt's grain, when its maps are in. */
  dress(maps: { normal: Texture; rough: Texture }): void;
  /** `run`: metres of road that have gone by under the car. `over`: how it goes as the car falls (how much of
      it there is, how wide it has opened, and how far down it is), the light at the opening's edge, and the
      ring a landing sends out over it. */
  set(l: FloorLook, run?: number, over?: { ground: number; hole: number; y: number; rim: Vec3; ring: [radius: number, power: number] }): void;
  /** Draws the mirror for this camera. `hide`: what must not be in it. */
  reflect(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, hide: { visible: boolean }[]): void;
  resize(width: number, height: number): void;
  retier(tier: Tier): void;
  /** The mirror's width, in pixels. */
  width(): number;
  dispose(): void;
};

/** One texel, standing in for a map that isn't in yet: the floor's shader is then the same before and after. */
function texel(r: number, g: number, b: number): Texture {
  const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

export function buildFloor(tier: Tier): Floor {
  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  const eye = new PerspectiveCamera();
  const toMirror = new Matrix4();
  const uniforms = {
    tMirror: { value: target.texture },
    uToMirror: { value: toMirror },
    uWet: { value: 0.5 },
    uRun: { value: 0 },
    uShine: { value: 1 },
    uFade: { value: [8, 26] },
    tShadow: { value: texel(255, 255, 255) },
    /** The car on the floor: x, z, turn, and how dark its shadow is. */
    uCar: { value: [0, 0, 0, 0] },
    uGround: { value: 1 },
    uHole: { value: 0 },
    uRim: { value: new Color() },
    uRing: { value: [0, 0] },
  };
  const material = new MeshStandardMaterial({ color: new Color(0.02, 0.02, 0.022), roughness: 1, metalness: 0, transparent: true, normalMap: texel(128, 128, 255), roughnessMap: texel(255, 191, 255) });
  material.normalScale.set(0.9, 0.9);
  material.name = "set:floor";
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nuniform mat4 uToMirror;\nvarying vec4 vMirror;\nvarying vec3 vAt;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 at = modelMatrix * vec4(position, 1.0);\nvAt = at.xyz;\nvMirror = uToMirror * at;");
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform sampler2D tMirror, tShadow;
        uniform float uWet, uShine, uRun;
        uniform vec2 uFade, uRing;
        uniform float uGround, uHole;
        uniform vec3 uRim;
        uniform vec4 uCar;
        varying vec4 vMirror;
        varying vec3 vAt;
        float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float n2(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + 1.0), f.x), f.y); }
        // 1 in a puddle, 0 on the bare grain.
        float puddle(vec2 p) { float n = n2(p * 0.55 + 3.7) * 0.6 + n2(p * 1.7) * 0.28 + n2(p * 5.1) * 0.12; return uWet <= 0.0 ? 0.0 : smoothstep(0.72 - uWet * 0.5, 0.8 - uWet * 0.42, n); }`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nfloat pool = puddle(vAt.xz + vec2(0.0, uRun));\nroughnessFactor = mix(roughnessFactor, 0.08, pool);\ndiffuseColor.rgb *= mix(1.0, 0.35, pool);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, pool * 0.94));")
      // The mirror shows what stands here; the studio's own reflection would double it, and lay its
      // colour over the black.
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\nreflectedLight.indirectSpecular *= 0.0;\nreflectedLight.directSpecular *= 0.0;")
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        vec3 up = nonPerturbedNormal;
        vec3 eyeward = normalize(vViewPosition);
        float graze = pow(1.0 - clamp(dot(up, eyeward), 0.0, 1.0), 3.0);
        vec2 ripple = (normal - up).xy;
        vec2 muv = vMirror.xy / vMirror.w + ripple * mix(0.05, 0.02, pool);
        // The grain smears the picture, along the line of sight most.
        float blur = mix(3.6, 0.4, pool);
        vec3 seen = textureLod(tMirror, muv, blur).rgb * 0.5 + (textureLod(tMirror, muv + vec2(0.0, 0.018), blur + 0.8).rgb + textureLod(tMirror, muv - vec2(0.0, 0.018), blur + 0.8).rgb) * 0.25;
        outgoingLight += min(seen, vec3(12.0)) * uShine * mix(0.1, 0.36, pool) * (0.3 + 1.5 * graze);
          vec2 rel = vAt.xz - uCar.xy;
          float cs = cos(uCar.z), sn = sin(uCar.z);
          rel = vec2(cs * rel.x - sn * rel.y, sn * rel.x + cs * rel.y);
          vec2 suv = vec2(rel.x / 3.2, -rel.y / 6.4) + 0.5;
          float sky = all(greaterThan(suv, vec2(0.01))) && all(lessThan(suv, vec2(0.99))) ? texture2D(tShadow, suv).r : 1.0;
          outgoingLight *= mix(1.0, sky, uCar.w);
          // The opening under the car, torn at its edge, with the next section's light coming up through it.
          float out_ = length(vAt.xz);
          float torn = uHole - out_ + (n2(vAt.xz * 1.3) - 0.5) * 1.6;
          float open = uHole <= 0.0 ? 0.0 : smoothstep(0.0, 0.5, torn);
          outgoingLight += uRim * (uHole <= 0.0 ? 0.0 : exp(-pow((torn + 0.25) * 1.6, 2.0)) * 1.6 + exp(-abs(torn) * 0.55) * 0.12);
          // A landing's ring, brightest where the road is wet.
          float ring = (out_ - uRing.x) / (0.16 + 0.12 * uRing.x);
          outgoingLight += uRim * uRing.y * exp(-ring * ring) * mix(0.55, 1.4, pool);
        diffuseColor.a = (1.0 - smoothstep(uFade.x, uFade.y, length(vAt.xz - cameraPosition.xz))) * uGround * (1.0 - open);
        #include <opaque_fragment>`,
      );
  };
  const mesh = new Mesh(new PlaneGeometry(SIDE, SIDE).rotateX(-Math.PI / 2), material);
  mesh.name = "floor";
  mesh.renderOrder = -1;
  mesh.userData.car = uniforms.uCar.value;
  mesh.userData.shadow = (t: Texture) => {
    uniforms.tShadow.value = t;
  };

  let share = MIRROR[tier];
  let size: [number, number] = [4, 4];
  const at = new Vector3();
  const to = new Vector3();
  const up = new Vector3();
  const resize = (width: number, height: number) => {
    size = [width, height];
    target.setSize(Math.max(4, Math.round(width * share)), Math.max(4, Math.round(height * share)));
  };
  return {
    mesh,
    dress({ normal, rough }) {
      material.normalMap = normal;
      material.roughnessMap = rough;
    },
    set(l, run = 0, over) {
      mesh.visible = !over || over.ground > 0;
      mesh.position.y = over?.y ?? 0;
      const there = over?.ground ?? 1;
      uniforms.uGround.value = there;
      // While it is only coming, or going, it hides nothing behind it.
      material.depthWrite = there === 1;
      uniforms.uHole.value = over?.hole ?? 0;
      if (over) uniforms.uRim.value.setRGB(...over.rim);
      uniforms.uRing.value = over?.ring ?? [0, 0];
      uniforms.uRun.value = run;
      // The grain goes by with the road: v runs from the far edge (0 at +z) to the near one.
      for (const map of new Set([material.normalMap, material.roughnessMap])) if (map) map.offset.y = (-(run / SIDE) * map.repeat.y) % 1;
      material.color.setRGB(...l.color);
      uniforms.uWet.value = l.wet;
      // It mirrors nothing until it is close.
      uniforms.uShine.value = l.shine * Math.max(0, 1 + (over?.y ?? 0) / 3);
      uniforms.uFade.value = l.fade;
    },
    reflect(renderer, scene, camera, hide) {
      camera.updateMatrixWorld();
      at.setFromMatrixPosition(camera.matrixWorld);
      const level = mesh.position.y;
      if (!mesh.visible || at.y - level <= 0.01) return;
      to.set(0, 0, -1).applyQuaternion(camera.quaternion).add(at);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      eye.position.set(at.x, 2 * level - at.y, at.z);
      eye.up.set(up.x, -up.y, up.z).negate();
      eye.lookAt(to.x, 2 * level - to.y, to.z);
      eye.near = camera.near;
      eye.far = camera.far;
      eye.updateMatrixWorld();
      // Seen from below the picture is upside down, so the lens's shift up is one down.
      eye.projectionMatrix.copy(camera.projectionMatrix);
      eye.projectionMatrix.elements[9] *= -1;
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      toMirror.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
      const was = [mesh, ...hide].map((o) => o.visible);
      const old = renderer.getRenderTarget();
      for (const o of [mesh, ...hide]) o.visible = false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, eye);
      renderer.setRenderTarget(old);
      [mesh, ...hide].forEach((o, i) => (o.visible = was[i]));
    },
    resize,
    retier(next) {
      share = MIRROR[next];
      resize(...size);
    },
    width: () => target.width,
    dispose() {
      target.dispose();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
