import {
  Color,
  DataTexture,
  EquirectangularReflectionMapping,
  FloatType,
  Group,
  InstancedMesh,
  type Material,
  Mesh,
  MeshStandardMaterial,
  NearestFilter,
  PMREMGenerator,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  type Object3D,
  type Texture,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { sharedKtx2 } from "../loading/ktx2";
import { circuit } from "../circuit";
import { NOISE_GLSL } from "./air";
import type { World } from "./index";
import { GLINT_LAMPS, type SurfaceUniforms } from "./reflections";
import { TILE } from "./surface";

export { GLINT_LAMPS } from "./reflections";

/* The lap's real surfaces, in a chunk of their own once the photos are in: photo-scanned asphalt, concrete
   and ground from Poly Haven (CC0, `npm run textures`), and the night sky for the asphalt to reflect. The asphalt carries the racing line rubbered in, and wet patches that catch the
   floodlights. A texture that fails to load leaves its surface as it was. */

/** Metres per texture repeat: the asphalt, and the ground beyond the track. */
const ASPHALT_TILE = 3;
const GROUND_TILE = 6;
/** How strongly the asphalt reflects the night sky. */
const ENVIRONMENT = 0.35;
/** How bright the floodlights' reflections are, and the most one point of road gives back; how brightly
    they light the asphalt under them. */
const GLINT_STRENGTH = 0.15;
const GLINT_MAX = 4;
const LAMP_DIFFUSE = 0.6;

type Maps = { color?: Texture; normal?: Texture; rough?: Texture };

/** The racing line's offset from the centreline (m) at `steps` points round the lap, one per texel, for the
    road's shader to find how far a point is from the line. Nearest-filtered: the shader blends neighbours
    itself, so it works where float textures can't be filtered. */
export function racingLineTexture(steps = 2048): DataTexture {
  const data = new Float32Array(steps);
  for (let i = 0; i < steps; i++) data[i] = circuit.line((i + 0.5) / steps);
  const tex = new DataTexture(data, steps, 1, RedFormat, FloatType);
  tex.wrapS = RepeatWrapping;
  tex.magFilter = tex.minFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const ASPHALT_VERTEX = /* glsl */ `
  attribute vec2 aLap;
  varying vec2 vLap;
  varying vec3 vSurfWorld;`;

const ASPHALT_FRAGMENT = /* glsl */ `
  uniform sampler2D uLine;
  uniform float uLineSteps;
  uniform vec3 uViewLamps[${GLINT_LAMPS}];
  uniform vec3 uLampColor;
  uniform float uWet;
  varying vec2 vLap;
  varying vec3 vSurfWorld;
  ${NOISE_GLSL}`;

/** After the albedo: the macro variation, the rubber on the racing line, the wet patches. */
const ASPHALT_ALBEDO = /* glsl */ `
  diffuseColor.rgb *= 0.85 + 0.3 * airNoise(vSurfWorld.xz / 23.0);
  float surfRubber = 0.0;
  #ifdef RUBBER
    float lx = vLap.x * uLineSteps - 0.5;
    float l0 = floor(lx);
    float lineAt = mix(
      texture2D(uLine, vec2((l0 + 0.5) / uLineSteps, 0.5)).r,
      texture2D(uLine, vec2((l0 + 1.5) / uLineSteps, 0.5)).r,
      lx - l0);
    surfRubber = (1.0 - smoothstep(0.5, 1.3, abs(vLap.y - lineAt))) * (0.75 + 0.25 * airNoise(vec2(vLap.x * 900.0, vLap.y * 2.0)));
  #endif
  diffuseColor.rgb *= 1.0 - 0.45 * surfRubber;
  float wetAt = 0.75 - 0.25 * uWet;
  float surfWet = uWet > 0.0 ? smoothstep(wetAt - 0.03, wetAt + 0.09, airFbm(vSurfWorld.xz / 9.0, 3)) : 0.0;
  diffuseColor.rgb *= mix(1.0, 0.65, surfWet);`;

/** The floodlights in the asphalt. Each of the nearest lights the asphalt under it (so its grain shows in
    the pool of light), and gives a highlight stretched along the view, as lamps smear into streaks on a
    wet road: anisotropic GGX, tight across the view and long along it, strongest where it's wet. */
const ASPHALT_LAMPS = /* glsl */ `
  {
    vec3 P = -vViewPosition;
    vec3 V = normalize(vViewPosition);
    vec3 T = normalize(cross(normal, V));
    vec3 B = cross(T, normal);
    float across = max(roughnessFactor, 0.06);
    float along = max(roughnessFactor * 4.0, 0.35);
    float glint = 0.0;
    float lit = 0.0;
    for (int i = 0; i < ${GLINT_LAMPS}; i++) {
      vec3 toLamp = uViewLamps[i] - P;
      float d2 = dot(toLamp, toLamp);
      vec3 L = toLamp * inversesqrt(d2);
      float nl = saturate(dot(normal, L));
      vec3 H = normalize(L + V);
      float ht = dot(H, T) / across;
      float hb = dot(H, B) / along;
      float hn = dot(H, normal);
      float k = ht * ht + hb * hb + hn * hn;
      glint += nl / (PI * across * along * k * k) / (1.0 + d2 / 900.0);
      lit += nl / (1.0 + d2 / 200.0);
    }
    outgoingLight += diffuseColor.rgb * uLampColor * lit * ${LAMP_DIFFUSE.toFixed(2)};
    outgoingLight += uLampColor * min(glint * ${GLINT_STRENGTH.toFixed(3)}, ${GLINT_MAX.toFixed(1)}) * (0.15 + 0.85 * surfWet);
  }`;

/** An asphalt material: the scanned maps, tiled every ASPHALT_TILE m (the ribbon's UVs are TILE m), with
    the macro variation, the wet patches, the floodlights' reflections, and on the road the rubber. */
type AsphaltUniforms = SurfaceUniforms & { uLine: { value: Texture }; uLineSteps: { value: number }; uViewLamps: { value: Vector3[] } };

/** Puts the nearest floodlights into the camera's space before each draw of a mesh, for its shader. */
function lampsInView(mesh: Mesh, uniforms: AsphaltUniforms) {
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    uniforms.uLamps.value.forEach((l, i) => uniforms.uViewLamps.value[i].copy(l).applyMatrix4(camera.matrixWorldInverse));
  };
}

function asphalt(maps: Maps, tint: number, rubber: boolean, uniforms: AsphaltUniforms) {
  for (const t of [maps.color, maps.normal, maps.rough]) t?.repeat.set(TILE / ASPHALT_TILE, TILE / ASPHALT_TILE);
  const material = new MeshStandardMaterial({
    color: new Color(tint, tint, tint),
    map: maps.color ?? null,
    normalMap: maps.normal ?? null,
    roughnessMap: maps.rough ?? null,
    roughness: 1,
    metalness: 0,
  });
  if (rubber) material.defines = { RUBBER: "" };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${ASPHALT_VERTEX}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vLap = aLap;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n  vSurfWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${ASPHALT_FRAGMENT}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n${ASPHALT_ALBEDO}`)
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\n  roughnessFactor *= 1.0 - 0.25 * surfRubber;\n  roughnessFactor = mix(roughnessFactor, 0.08, surfWet);",
      )
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, surfWet * 0.85));")
      .replace("#include <opaque_fragment>", `${ASPHALT_LAMPS}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => (rubber ? "asphalt-rubber" : "asphalt");
  return material;
}

/** A copy of a plain material with the maps on (to replace it on every mesh that uses it), or nothing if
    its colour didn't arrive. */
function dressed(material: Material | undefined, maps: Maps, color: string, repeat = 1): MeshStandardMaterial | undefined {
  if (!(material instanceof MeshStandardMaterial) || !maps.color) return undefined;
  const m = material.clone();
  for (const t of [maps.color, maps.normal, maps.rough]) t?.repeat.set(repeat, repeat);
  m.map = maps.color;
  m.color.set(color);
  if (maps.normal) m.normalMap = maps.normal;
  if (maps.rough) {
    m.roughnessMap = maps.rough;
    m.roughness = 1;
  }
  return m;
}

const byName = (world: World, name: string) => world.group.getObjectByName(name) as Mesh | undefined;

/** A stand-in for `mesh` wearing `material`, for compiling the shader it will draw with (instanced if it is). */
function standIn(mesh: Mesh, material: Material): Mesh {
  if (!(mesh instanceof InstancedMesh)) return new Mesh(mesh.geometry, material);
  const m = new InstancedMesh(mesh.geometry, material, 1);
  m.instanceColor = mesh.instanceColor;
  return m;
}

/** The asphalt's uniforms, one set per world: the road and the pit lane load apart and share them. */
const asphaltUniforms = new WeakMap<World, AsphaltUniforms>();
function uniformsFor(world: World): AsphaltUniforms {
  let u = asphaltUniforms.get(world);
  if (!u) {
    const steps = 2048;
    u = {
      ...world.surfaces.uniforms,
      uLine: { value: racingLineTexture(steps) },
      uLineSteps: { value: steps },
      uViewLamps: { value: Array.from({ length: GLINT_LAMPS }, () => new Vector3()) },
    };
    asphaltUniforms.set(world, u);
  }
  return u;
}

/** Which surfaces to load: those seen all round the lap (the track's asphalt, the walls' concrete, the
    verges' ground, and the night sky), the pit lane's asphalt, or both. */
export type SurfaceSet = "lap" | "pit" | "all";

/** Loads surfaces (and with the lap's, the night sky), compiles every new material, then puts them all on
    the world at once, so no frame stops to compile a shader. Never rejects: "partial" when anything didn't
    load (what did is in place). `base` is the site's base URL; `compile` compiles an object's shaders
    ahead; `onProgress` hears each download's progress with its URL. The page's one KTX2 decoder does the
    decoding; whoever loads last frees it (`releaseKtx2`). */
export async function loadSurfaces(
  renderer: WebGLRenderer,
  world: World,
  base: string,
  compile: (o: Object3D) => Promise<void>,
  which: SurfaceSet = "all",
  onProgress?: (url: string, e: ProgressEvent) => void,
): Promise<"loaded" | "partial"> {
  const ktx2 = sharedKtx2(renderer);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const lap = which !== "pit";
  const pitToo = which !== "lap";
  let failed = 0;
  const load = (url: string, srgb: boolean): Promise<Texture | undefined> =>
    ktx2.loadAsync(url, onProgress && ((e) => onProgress(url, e))).then(
      (t) => {
        t.wrapS = t.wrapT = RepeatWrapping;
        t.anisotropy = anisotropy;
        if (srgb) t.colorSpace = SRGBColorSpace;
        return t;
      },
      (e: unknown) => {
        failed++;
        console.warn(`The surface ${url} didn't load, so it stays as it was.`, e);
        return undefined;
      },
    );
  const set = async (id: string): Promise<Maps> => {
    const [color, normal, rough] = await Promise.all([
      load(`${base}textures/${id}-color.ktx2`, true),
      load(`${base}textures/${id}-normal.ktx2`, false),
      load(`${base}textures/${id}-rough.ktx2`, false),
    ]);
    return { color, normal, rough };
  };
  const none: Maps = {};
  const [track, pit, concrete, ground] = await Promise.all([
    lap ? set("asphalt_track") : none,
    pitToo ? set("asphalt_pit_lane") : none,
    lap ? set("brushed_concrete") : none,
    lap ? set("forest_ground_04") : none,
    lap
      ? nightSky(renderer, world, base, onProgress).catch((e: unknown) => {
          failed++;
          console.warn("The night sky didn't load, so the asphalt reflects nothing.", e);
        })
      : undefined,
  ]);
  const uniforms = uniformsFor(world);
  // The asphalt replaces the plain material only when its colour arrived: without it, the road keeps
  // its own. The concrete and the ground replace theirs on every mesh that shares them.
  const road = byName(world, "road");
  const pitLane = byName(world, "pit-lane");
  const own = new Map<Mesh, MeshStandardMaterial>();
  if (road && track.color) own.set(road, asphalt(track, 1, true, uniforms));
  if (pitLane && pit.color) own.set(pitLane, asphalt(pit, 0.85, false, uniforms));
  // The asphalt reflects the night sky: now if it's in, or when it arrives.
  reflect(world, [...own.values()]);
  const shared = new Map<Material, MeshStandardMaterial>();
  const share = (mesh: Mesh | undefined, next: MeshStandardMaterial | undefined) => {
    if (mesh && next) shared.set(mesh.material as Material, next);
  };
  share(byName(world, "barriers"), dressed(byName(world, "barriers")?.material as Material, concrete, "#d8d9da"));
  share(byName(world, "ground"), dressed(byName(world, "ground")?.material as Material, ground, "#353a35", 3000 / GROUND_TILE));

  // Every shader compiled first, on stand-ins (a lost GPU context compiles nothing; the restore does).
  const users = new Map<Material, Mesh>();
  world.group.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && shared.has(m.material as Material) && !users.has(m.material as Material)) users.set(m.material as Material, m);
  });
  const stands = new Group();
  for (const [mesh, next] of own) stands.add(standIn(mesh, next));
  for (const [was, next] of shared) {
    const user = users.get(was);
    if (user) stands.add(standIn(user, next));
  }
  await compile(stands).catch((e: unknown) => console.warn("The surfaces' shaders didn't compile ahead; they compile as they draw.", e));

  // Then all at once.
  for (const [mesh, next] of own) {
    (mesh.material as Material).dispose();
    mesh.material = next;
    lampsInView(mesh, uniforms);
  }
  world.group.traverse((o) => {
    const m = o as Mesh;
    const next = m.isMesh ? shared.get(m.material as Material) : undefined;
    if (next) m.material = next;
  });
  for (const was of shared.keys()) was.dispose();
  return failed ? "partial" : "loaded";
}

/** The night sky the asphalt reflects, per world: the materials waiting for it, and once it's in, its
    prefiltered map (only the asphalt wears it: lighting every surface with it cost a fifth of a frame for
    light no one could see). The road and the pit lane load apart, so either may come first. */
type Sky = { materials: Set<MeshStandardMaterial>; make?: () => void; target?: WebGLRenderTarget };
const skies = new WeakMap<World, Sky>();
const skyOf = (world: World): Sky => {
  let s = skies.get(world);
  if (!s) skies.set(world, (s = { materials: new Set() }));
  return s;
};

const wear = (m: MeshStandardMaterial, target: WebGLRenderTarget) => {
  m.envMap = target.texture;
  m.envMapIntensity = ENVIRONMENT;
  m.needsUpdate = true;
};

/** These materials reflect the night sky: at once if it's in, otherwise when it arrives. */
function reflect(world: World, materials: MeshStandardMaterial[]) {
  const sky = skyOf(world);
  for (const m of materials) {
    sky.materials.add(m);
    if (sky.target) wear(m, sky.target);
  }
}

/** Loads the night sky, then puts it, through PMREM, on every material waiting for it, and makes it again
    when a lost GPU context comes back (the prefiltered map lives only on the GPU). */
async function nightSky(renderer: WebGLRenderer, world: World, base: string, onProgress?: (url: string, e: ProgressEvent) => void): Promise<void> {
  const url = `${base}textures/moonless_golf.hdr`;
  const hdr = await new HDRLoader().loadAsync(url, onProgress && ((e) => onProgress(url, e)));
  hdr.mapping = EquirectangularReflectionMapping;
  const sky = skyOf(world);
  sky.make = () => {
    const pmrem = new PMREMGenerator(renderer);
    const next = pmrem.fromEquirectangular(hdr);
    pmrem.dispose();
    sky.target?.dispose();
    sky.target = next;
    for (const m of sky.materials) wear(m, next);
  };
  sky.make();
  renderer.domElement.addEventListener("webglcontextrestored", sky.make);
}
