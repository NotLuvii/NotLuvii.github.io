import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Color,
  DataTexture,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { circuit, CORNERS, PIT_LANE, TRACK_WIDTH } from "../circuit";
import { NOISE_GLSL } from "./air";
import { rng } from "./random";

/* The circuit's surface (asphalt, pit lane, edge lines, kerbs, ground) and the night sky above it. All of
   it is generated here, so the first frame needs no downloads. */

/** The sky's colours: Phase 4 grades them per chapter. The horizon is also the fog's colour, so the far
    ground melts into the sky. */
export const ZENITH = new Color("#05070d");
export const HORIZON = new Color("#1a1d26");
/** Where the fog starts and where it hides everything, in metres from the camera. */
export const FOG = { near: 30, far: 240 } as const;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Heading about the vertical axis, so an object's local z runs along the track at u. */
export const yaw = (u: number) => {
  const t = circuit.tangent(u);
  return Math.atan2(t[0], t[2]);
};

/** The pit lane's ramps, as lap positions: it blends off the track over this distance and back on. */
export const PIT_RAMP = 70 / circuit.length;
/** The pit lane's centre at lap position u, metres right of the track's centreline (0 off the pits). */
export const pitCentre = (u: number) =>
  PIT_LANE.side * smoothstep(PIT_LANE.from - PIT_RAMP, PIT_LANE.from, u) * (1 - smoothstep(PIT_LANE.to, PIT_LANE.to + PIT_RAMP, u));

/** Metres of asphalt per texture repeat, both ways. */
export const TILE = 4;

/** A flat strip along the lap from u0 to u1 between two offsets from the centreline, at a height, facing
    up, with UVs in texture tiles (along the lap, and across it), and `aLap`: each vertex's lap position
    and its metres across from the centreline (the road's shader finds the racing line with it). */
export function ribbon(u0: number, u1: number, steps: number, left: (u: number) => number, right: (u: number) => number, y: number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const lap: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = u0 + ((u1 - u0) * i) / steps;
    const along = (u * circuit.length) / TILE;
    pos.push(...circuit.at(u, left(u), y), ...circuit.at(u, right(u), y));
    uv.push(along, left(u) / TILE, along, right(u) / TILE);
    lap.push(u, left(u), u, right(u));
    if (i < steps) {
      const a = 2 * i;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); // counter-clockwise seen from above: facing up
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("aLap", new Float32BufferAttribute(lap, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Joins strips into one geometry (positions, UVs, normals and indices). */
function merge(parts: BufferGeometry[]): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (const g of parts) {
    const base = pos.length / 3;
    pos.push(...(g.getAttribute("position").array as Float32Array));
    uv.push(...(g.getAttribute("uv").array as Float32Array));
    nor.push(...(g.getAttribute("normal").array as Float32Array));
    for (const i of g.getIndex()!.array) idx.push(base + i);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

const toSrgbByte = (linear: number) => {
  const c = linear <= 0.0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, c)) * 255);
};

/** Asphalt: fine aggregate over soft patches, linear albedo 0.07–0.13, the same on every visit. */
export function asphaltTexture(): DataTexture {
  const N = 256;
  const C = 16;
  const random = rng(7);
  const coarse = Array.from({ length: C * C }, () => random());
  const at = (x: number, y: number) => coarse[((y + C) % C) * C + ((x + C) % C)];
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const fx = (x / N) * C;
      const fy = (y / N) * C;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const sx = smoothstep(0, 1, fx - x0);
      const sy = smoothstep(0, 1, fy - y0);
      const patch = (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
      const grain = random();
      const v = toSrgbByte(0.07 + 0.06 * (0.55 * grain + 0.45 * patch));
      data.set([v, v, v, 255], (y * N + x) * 4);
    }
  const tex = new DataTexture(data, N, N);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** The road, the pit lane, the white edge lines, the kerbs and the ground. */
export function buildSurface(): Group {
  const group = new Group();
  group.name = "surface";
  const half = TRACK_WIDTH / 2;
  const asphalt = asphaltTexture();

  const road = new Mesh(ribbon(0, 1, 1600, () => -half, () => half, 0.02), new MeshStandardMaterial({ map: asphalt, roughness: 0.85, metalness: 0 }));
  road.name = "road";
  group.add(road);

  // The pit lane, with its entry and exit ramps blending off and back onto the track.
  const pit = new Mesh(
    ribbon(PIT_LANE.from - PIT_RAMP, PIT_LANE.to + PIT_RAMP, 300, (u) => pitCentre(u) - 4, (u) => pitCentre(u) + 4, 0.015),
    new MeshStandardMaterial({ map: asphalt, color: new Color(0.8, 0.8, 0.8), roughness: 0.9, metalness: 0 }),
  );
  pit.name = "pit-lane";
  group.add(pit);

  // White lines 0.25 m wide, 0.3 m in from each edge.
  const edges = new Mesh(
    merge([
      ribbon(0, 1, 1600, () => -half + 0.3, () => -half + 0.55, 0.03),
      ribbon(0, 1, 1600, () => half - 0.55, () => half - 0.3, 0.03),
    ]),
    new MeshStandardMaterial({ color: new Color("#d9d7d0"), roughness: 0.6, metalness: 0 }),
  );
  edges.name = "edge-lines";
  group.add(edges);

  // Kerbs: blocks along both edges through every corner, alternating white and graphite.
  const step = 2 / circuit.length;
  const spots: { u: number; side: number }[] = [];
  for (const c of CORNERS)
    for (let u = c.u - 15 * step; u <= c.u + 15 * step; u += step) for (const side of [-half - 0.6, half + 0.6]) spots.push({ u, side });
  const kerbs = new InstancedMesh(new BoxGeometry(1.2, 0.1, 1.9), new MeshStandardMaterial({ roughness: 0.7, metalness: 0 }), spots.length);
  kerbs.name = "kerbs";
  const dummy = new Object3D();
  const white = new Color("#e8e6df");
  const graphite = new Color("#2a2b2e");
  spots.forEach((s, i) => {
    dummy.position.set(...circuit.at(s.u, s.side, 0.05));
    dummy.rotation.set(0, yaw(s.u), 0);
    dummy.updateMatrix();
    kerbs.setMatrixAt(i, dummy.matrix);
    kerbs.setColorAt(i, i % 4 < 2 ? white : graphite);
  });
  group.add(kerbs);

  // The ground, wide enough to reach the fog.
  const ground = new Mesh(new PlaneGeometry(3000, 3000), new MeshStandardMaterial({ color: new Color("#0b0d0c"), roughness: 1, metalness: 0 }));
  ground.name = "ground";
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(300, 0, -300);
  group.add(ground);
  return group;
}

const SKY_RADIUS = 900;

/** Cloud cover at a direction on the sky: fbm on a plane above the camera, drifting with the clock,
    covering `cover` (0–1) of the sky, thinning into the horizon. */
const CLOUD_GLSL = /* glsl */ `
  ${NOISE_GLSL}
  float cloudCover(vec3 d, float t, float cover) {
    float up = max(d.y, 0.0);
    vec2 p = d.xz / (up + 0.12) * 0.9 + vec2(t * 0.012, t * 0.005);
    return smoothstep(1.0 - cover - 0.12, 1.0 - cover + 0.22, airFbm(p, 4)) * smoothstep(0.0, 0.12, up);
  }`;

/** The night sky: a gradient dome from the horizon up, with clouds drifting across it and 900 twinkling
    stars above 15° that the clouds hide. It is moved to the camera every time the camera moves, so it is
    always the same distance away. The mood sets its colours, its cloud cover and its clock. */
export function buildSky(): Mesh {
  const sky = new Mesh(
    new SphereGeometry(SKY_RADIUS, 32, 16),
    new ShaderMaterial({
      uniforms: { uZenith: { value: ZENITH.clone() }, uHorizon: { value: HORIZON.clone() }, uTime: { value: 0 }, uClouds: { value: 0.3 } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform float uTime;
        uniform float uClouds;
        varying vec3 vDir;
        ${CLOUD_GLSL}
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.45, d.y));
          // Clouds lit from below by the circuit's lights: a little brighter than the sky's horizon.
          col = mix(col, uHorizon * 1.7 + vec3(0.002), cloudCover(d, uTime, uClouds) * 0.9);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
  sky.name = "sky";
  sky.renderOrder = -1;
  sky.frustumCulled = false;

  const random = rng(11);
  const pos: number[] = [];
  const bright: number[] = [];
  const minY = Math.sin((15 * Math.PI) / 180);
  const v = new Vector3();
  while (pos.length < 900 * 3) {
    v.set(random() * 2 - 1, random(), random() * 2 - 1);
    if (v.lengthSq() > 1 || v.lengthSq() < 1e-4) continue;
    v.normalize();
    if (v.y < minY) continue;
    v.multiplyScalar(SKY_RADIUS * 0.97);
    pos.push(v.x, v.y, v.z);
    bright.push(0.35 + 0.65 * random() ** 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("aBright", new Float32BufferAttribute(bright, 1));
  const stars = new Points(
    g,
    new ShaderMaterial({
      name: "air:stars",
      uniforms: { uTime: { value: 0 }, uClouds: { value: 0.3 } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uClouds;
        attribute float aBright;
        varying float vBright;
        ${CLOUD_GLSL}
        void main() {
          // Each star twinkles at its own rate; the clouds hide it.
          float twinkle = 0.72 + 0.28 * sin(uTime * (1.3 + 2.7 * fract(aBright * 91.7)) + aBright * 40.0);
          vBright = aBright * twinkle * (1.0 - cloudCover(normalize(position), uTime, uClouds));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = 1.5;
        }`,
      fragmentShader: /* glsl */ `
        varying float vBright;
        void main() {
          gl_FragColor = vec4(vec3(0.9, 0.93, 1.0) * vBright, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      fog: false,
      depthWrite: false,
    }),
  );
  stars.name = "stars";
  stars.renderOrder = -1;
  stars.frustumCulled = false;
  sky.add(stars);
  return sky;
}
