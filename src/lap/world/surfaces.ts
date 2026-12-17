import {
  Color,
  DataTexture,
  EquirectangularReflectionMapping,
  FloatType,
  type Material,
  type Mesh,
  MeshStandardMaterial,
  NearestFilter,
  PMREMGenerator,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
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

/** Puts maps on a plain material in place (shared by every instance that uses it). */
function dress(material: Material | undefined, maps: Maps, color: string, repeat = 1) {
  if (!(material instanceof MeshStandardMaterial)) return;
  for (const t of [maps.color, maps.normal, maps.rough]) t?.repeat.set(repeat, repeat);
  if (maps.color) material.map = maps.color;
  if (maps.normal) material.normalMap = maps.normal;
  if (maps.rough) {
    material.roughnessMap = maps.rough;
    material.roughness = 1;
  }
  if (maps.color) material.color.set(color);
  material.needsUpdate = true;
}

const byName = (world: World, name: string) => world.group.getObjectByName(name) as Mesh | undefined;

/** Loads the surfaces and puts them on the world, then the night sky in the asphalt. Never rejects:
    "partial" when anything didn't load (what did is in place). `base` is the site's base URL. */
export async function loadSurfaces(renderer: WebGLRenderer, world: World, base: string): Promise<"loaded" | "partial"> {
  // One decoding worker: the surfaces arrive while the reader is already scrolling, and four workers
  // decoding at once take the CPU from the frames (a phone's most of all).
  const ktx2 = new KTX2Loader().setWorkerLimit(1).detectSupport(renderer);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  let failed = 0;
  const load = (url: string, srgb: boolean): Promise<Texture | undefined> =>
    ktx2.loadAsync(url).then(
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
  try {
    const [track, pit, concrete, ground] = await Promise.all([set("asphalt_track"), set("asphalt_pit_lane"), set("brushed_concrete"), set("forest_ground_04")]);

    const steps = 2048;
    const uniforms: AsphaltUniforms = {
      ...world.surfaces.uniforms,
      uLine: { value: racingLineTexture(steps) },
      uLineSteps: { value: steps },
      uViewLamps: { value: Array.from({ length: GLINT_LAMPS }, () => new Vector3()) },
    };
    // The asphalt replaces the plain material only when its colour arrived: without it, the road keeps
    // its own.
    const road = byName(world, "road");
    const plainRoad = road?.material;
    if (road && track.color) {
      road.material = asphalt(track, 1, true, uniforms);
      lampsInView(road, uniforms);
    }
    const pitLane = byName(world, "pit-lane");
    const plainPit = pitLane?.material;
    if (pitLane && pit.color) {
      pitLane.material = asphalt(pit, 0.85, false, uniforms);
      lampsInView(pitLane, uniforms);
    }
    dress(byName(world, "barriers")?.material as Material, concrete, "#d8d9da");
    dress(byName(world, "pit-wall")?.material as Material, concrete, "#d8d9da");
    const plain = byName(world, "ground");
    dress(plain?.material as Material, ground, "#353a35", 3000 / GROUND_TILE);

    const asphalts = [road, pitLane].map((m) => m?.material).filter((m): m is MeshStandardMaterial => m instanceof MeshStandardMaterial && !!m.map && m !== plainRoad && m !== plainPit);
    await environment(renderer, asphalts, base).catch((e: unknown) => {
      failed++;
      console.warn("The night sky didn't load, so the asphalt reflects nothing.", e);
    });
  } finally {
    ktx2.dispose();
  }
  return failed ? "partial" : "loaded";
}

/** The night sky, through PMREM, as what the asphalt reflects (only the asphalt: lighting every surface
    with it cost a fifth of a frame for light no one could see); made again when a lost GPU context comes
    back (the prefiltered map lives only on the GPU). */
async function environment(renderer: WebGLRenderer, materials: MeshStandardMaterial[], base: string): Promise<void> {
  const sky = await new HDRLoader().loadAsync(`${base}textures/moonless_golf.hdr`);
  sky.mapping = EquirectangularReflectionMapping;
  let target: WebGLRenderTarget | undefined;
  const make = () => {
    const pmrem = new PMREMGenerator(renderer);
    const next = pmrem.fromEquirectangular(sky);
    pmrem.dispose();
    target?.dispose();
    target = next;
    for (const m of materials) {
      m.envMap = next.texture;
      m.envMapIntensity = ENVIRONMENT;
      m.needsUpdate = true;
    }
  };
  make();
  renderer.domElement.addEventListener("webglcontextrestored", make);
}
