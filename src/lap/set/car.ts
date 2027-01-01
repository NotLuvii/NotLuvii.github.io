import { BufferAttribute, type BufferGeometry, Color, Euler, Group, Matrix3, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D, Quaternion, ShaderChunk, Vector2, Vector3 } from "three";
import type { Vec3 } from "../keyframes";
import { guessLight, LIT_STEPS, OPEN_SIDE, SIDES, turnedSides } from "./lit";
import { DROOP, float, type Hang, HELD, LEAN, loose, MIDDLE, NOSE } from "./hover";

/* The car, in an original livery painted here (the model comes with no textures): bone white over black,
   split by a line of the chapter's colour. Its parts come away from it along the lines it really comes
   apart on. */

/** Where a part stands away from its place on the car: metres, and turns (radians) about its own middle. */
export type Place = { at: Vec3; turn: Vec3 };

/** Where each part goes when the car is fully open, in metres. */
export const OPEN: Record<string, Vec3> = {
  "front-wing": [0, -0.12, 1.3],
  nose: [0, 0.12, 0.82],
  cover: [0, 1.15, -0.25],
  "pod-left": [1.15, 0.12, 0],
  "pod-right": [-1.15, 0.12, 0],
  "rear-wing": [0, 0.5, -1.25],
  floor: [0, -0.02, 0],
  engine: [0, 0.32, -0.1],
  "wheel-front-left": [0.85, 0, 0.35],
  "wheel-front-right": [-0.85, 0, 0.35],
  "wheel-rear-left": [0.85, 0, -0.5],
  "wheel-rear-right": [-0.85, 0, -0.5],
};
/** Parts leave one after another: when each starts, of the whole opening. */
const ORDER = ["cover", "pod-left", "pod-right", "nose", "front-wing", "rear-wing", "wheel-front-left", "wheel-front-right", "wheel-rear-left", "wheel-rear-right", "engine", "floor"];
const EACH = 0.55;

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));

/** How far a part has come away when the car is `open` (0 shut, 1 fully open). */
export function away(part: string, open: number): Vec3 {
  const to = OPEN[part];
  if (!to) return [0, 0, 0];
  const start = (Math.max(0, ORDER.indexOf(part)) / (ORDER.length - 1)) * (1 - EACH);
  const k = ease((open - start) / EACH);
  return [to[0] * k, to[1] * k, to[2] * k];
}

const HUE = { value: new Color(1, 0, 0) };
const HEAT = { value: 0 };
/** A sheet of light that sweeps across the bodywork: where it stands along the world's x, and how bright. */
const SCAN = { value: new Vector2() };

/** What each side of the studio gives off, as the car has its sides; the world's ways, as the car has them; and how far
    the car is shut, 0–1: the light baked into it is a shut car's (lit.ts). */
const ROUND = { value: SIDES.map(() => new Vector3()) };
const TO_CAR = { value: new Matrix3() };
const SHUT = { value: 1 };
const LIT_VERT = ["#include <common>\nattribute vec4 litA;\nattribute vec4 litB;\nvarying vec3 vLitA;\nvarying vec3 vLitB;", "#include <begin_vertex>\nvLitA = litA.xyz;\nvLitB = litB.xyz;"] as const;
const LIT_PARS = /* glsl */ `
  uniform vec3 uRound[6];
  uniform mat3 uToCar;
  uniform float uShut;
  varying vec3 vLitA;
  varying vec3 vLitB;
  // What reaches this point from each side: over what would, with nothing in the way.
  vec3 gotP, gotN, bareP, bareN;
  vec3 openSide(vec3 c) { vec3 k = max(vec3(0.0), c + ${OPEN_SIDE.wrap.toFixed(4)}) / ${(1 + OPEN_SIDE.wrap).toFixed(4)}; return ${OPEN_SIDE.most.toFixed(3)} * k * k; }
  vec3 inCar(vec3 v) { return uToCar * inverseTransformDirection(v, viewMatrix); }
  void reach(vec3 n, float sky) {
    vec3 c = inCar(n);
    bareP = openSide(c);
    bareN = openSide(-c);
    vec3 a = vLitA * vLitA / ${LIT_STEPS ** 2}.0, b = vLitB * vLitB / ${LIT_STEPS ** 2}.0;
    gotP = mix(bareP * sky, vec3(a.x, a.z, b.y), uShut);
    gotN = mix(bareN * sky, vec3(a.y, b.x, b.z), uShut);
  }
  vec3 roundLight() {
    return uRound[0] * gotP.x + uRound[1] * gotN.x + uRound[2] * gotP.y + uRound[3] * gotN.y + uRound[4] * gotP.z + uRound[5] * gotN.z;
  }
  // How much of what comes from there gets here.
  float held(vec3 way) {
    vec3 d = inCar(way);
    vec3 of = clamp(mix((gotN + 0.02) / (bareN + 0.02), (gotP + 0.02) / (bareP + 0.02), step(0.0, d)), 0.0, 1.0);
    return dot(d * d, of);
  }`;
/** The light on the bodywork: the studio's as it was traced, and a lamp's only as far as it gets. Where a lamp throws a
    shadow of its own, that says it sharper, and this only softens it. */
const LIT_BEGIN = ShaderChunk.lights_fragment_begin
  .replace("IncidentLight directLight;", "reach(normal, vColor.r);\nIncidentLight directLight;")
  .replace("getPointLightInfo( pointLight, geometryPosition, directLight );", "getPointLightInfo( pointLight, geometryPosition, directLight );\ndirectLight.color *= held(directLight.direction);")
  .replace("getSpotLightInfo( spotLight, geometryPosition, directLight );", "getSpotLightInfo( spotLight, geometryPosition, directLight );\n#if NUM_SPOT_LIGHT_SHADOWS > 0\ndirectLight.color *= mix(1.0, held(directLight.direction), 0.5);\n#else\ndirectLight.color *= held(directLight.direction);\n#endif");
const LIT_MAPS = /* glsl */ `
  #include <lights_fragment_maps>
  iblIrradiance = PI * roundLight();`;
const LIT_SHADE = /* glsl */ `
  #include <aomap_fragment>
  float seenSky = vColor.r;
  float comes = held(reflect(-geometryViewDir, normal));
  comes *= comes;
  reflectedLight.indirectSpecular *= mix(0.03, 1.0, comes);
  reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.55));`;

/** Shades by the sky each point sees (the model's vertex colours), reflections included. */
const SHADE = /* glsl */ `
  #include <aomap_fragment>
  float seenSky = vColor.r;
  reflectedLight.indirectSpecular *= mix(0.04, 1.0, seenSky);
  // The strips draw the shape; a lamp's own glint stays under what flares.
  reflectedLight.directSpecular = min(reflectedLight.directSpecular * mix(0.25, 1.0, seenSky), vec3(0.55));`;
const SHADE_COAT = /* glsl */ `
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= mix(0.03, 1.0, COMES);
    // A lamp is a point, and varnish would mirror it as one, bright enough to flare: the strips do the shining.
    clearcoatSpecularDirect *= 0.06;
  #endif`;

/** The sweep: a bright edge, and a glow that fades behind it. */
export const SWEEP = /* glsl */ `
  float past = uScan.x - vAcross;
  totalEmissiveRadiance += uHue * uScan.y * (2.6 * exp(-past * past * 9000.0) + 0.16 * step(0.0, past) * exp(-max(past, 0.0) * 7.0));`;

/** Light under the surface. A pearl is layers of varnish: what goes in beside comes out a little past the edge of its
    shadow, and where the bodywork is thin (`thin`: its wings, and its edges) a light behind it glows through, in the
    section's colour. No light more is drawn for it: these are the rig's own four. */
const SEEP = { value: 1 };
const SEEPS = /* glsl */ `
  uniform float uSeep;
  vec3 seep(const in IncidentLight l, vec3 n, vec3 v, float thin) {
    float facing = dot(n, l.direction);
    float past = (facing + 0.55) / 1.55;
    float soft = max(0.0, past * past * step(0.0, past) - max(facing, 0.0));
    float through = pow(saturate(dot(v, -normalize(l.direction + 0.3 * n))), 2.5) * smoothstep(0.25, -0.35, facing);
    return l.color * RECIPROCAL_PI * (0.45 * soft + 3.2 * thin * through);
  }`;
const SEEPING = /* glsl */ `
  {
    vec3 inside = vec3(0.0);
    IncidentLight lamp;
    float thin = wings(vCar) + 0.3 * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);
    #if NUM_POINT_LIGHTS > 0
      #pragma unroll_loop_start
      for (int i = 0; i < NUM_POINT_LIGHTS; i ++) {
        getPointLightInfo(pointLights[ i ], geometryPosition, lamp);
        inside += seep(lamp, geometryNormal, geometryViewDir, thin);
      }
      #pragma unroll_loop_end
    #endif
    #if NUM_SPOT_LIGHTS > 0
      #pragma unroll_loop_start
      for (int i = 0; i < NUM_SPOT_LIGHTS; i ++) {
        getSpotLightInfo(spotLights[ i ], geometryPosition, lamp);
        inside += seep(lamp, geometryNormal, geometryViewDir, thin);
      }
      #pragma unroll_loop_end
    #endif
    // It comes out the colour of what it went through, and not where the paint is black.
    vec3 flesh = uHue * 0.8 + 0.12;
    reflectedLight.directDiffuse += inside / (1.0 + 1.4 * max(inside.r, max(inside.g, inside.b))) * flesh * uSeep * white * mix(0.25, 1.0, seenSky);
  }`;

/** The light on a part, ready for its shader: the model's own, and where it has none, as good a guess. */
function light(g: BufferGeometry): void {
  const lots = [0, 1].map((k) => g.getAttribute(`_lit_${"ab"[k]}`) as BufferAttribute | undefined);
  if (!lots[0]) {
    const [n, sky] = [g.getAttribute("normal"), g.getAttribute("color")];
    const to = [0, 1].map(() => new Uint8Array(4 * n.count));
    for (let i = 0; i < n.count; i++) guessLight([n.getX(i), n.getY(i), n.getZ(i)], sky.getX(i)).forEach((v, k) => to[k].set(v, 4 * i));
    to.forEach((v, k) => (lots[k] = new BufferAttribute(v, 4)));
  }
  lots.forEach((a, k) => g.setAttribute(`lit${"AB"[k]}`, a!).deleteAttribute(`_lit_${"ab"[k]}`));
}

/** A glint is as bright as this and no brighter: a pixel that catches a lamp head on would flare, and flicker as the car
    turns. */
const GLINTS = /* glsl */ `
reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(4.0));
#ifdef USE_CLEARCOAT
clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(5.0));
#endif
`;

type Std = MeshStandardMaterial;
function patch(m: Std, o: { body?: string; pars?: string; emissive?: string; place?: boolean; scan?: boolean; seeps?: boolean; wheel?: boolean }) {
  m.vertexColors = true;
  m.onBeforeCompile = (s) => {
    s.uniforms.uHue = HUE;
    s.uniforms.uHeat = HEAT;
    s.uniforms.uSeep = SEEP;
    if (!o.wheel) {
      Object.assign(s.uniforms, { uRound: ROUND, uToCar: TO_CAR, uShut: SHUT });
      s.vertexShader = s.vertexShader.replace("#include <common>", LIT_VERT[0]).replace("#include <begin_vertex>", LIT_VERT[1]);
    }
    if (o.scan) {
      s.uniforms.uScan = SCAN;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vAcross;").replace("#include <project_vertex>", "#include <project_vertex>\nvAcross = (modelMatrix * vec4(transformed, 1.0)).x;");
    }
    if (o.place) s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 onCar;\nvarying vec3 vCar;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCar = onCar;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uHue;\nuniform float uHeat;\n${o.place ? "varying vec3 vCar;" : ""}\n${o.scan ? "varying float vAcross;\nuniform vec2 uScan;" : ""}\n${o.wheel ? "" : LIT_PARS}\n${o.pars ?? ""}`)
      .replace("#include <color_fragment>", `${o.wheel ? "diffuseColor.rgb *= vColor.r;" : ""}\n${o.body ?? ""}`)
      .replace("#include <lights_fragment_begin>", o.wheel ? "#include <lights_fragment_begin>" : LIT_BEGIN)
      .replace("#include <lights_fragment_maps>", o.wheel ? "#include <lights_fragment_maps>" : LIT_MAPS)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${o.emissive ?? ""}\n${o.scan ? SWEEP : ""}`)
      .replace("#include <aomap_fragment>", (o.wheel ? SHADE : LIT_SHADE) + SHADE_COAT.replace("COMES", o.wheel ? "seenSky" : "comes") + (o.seeps ? SEEPING : "") + GLINTS);
    if (o.seeps) s.fragmentShader = s.fragmentShader.replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${SEEPS}`);
  };
  m.customProgramCacheKey = () => m.name;
  return m;
}

function materials(): Record<string, Std> {
  const std = (name: string, color: string, roughness: number, metalness = 0) => {
    const m = new MeshStandardMaterial({ color: new Color(color), roughness, metalness });
    m.name = `car:${name}`;
    return m;
  };
  // A pearl: half of what it shows is its own white, and half the lights it stands among, which is what draws its shape.
  const paint = new MeshPhysicalMaterial({ color: new Color("#b9b5ad"), roughness: 0.46, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 });
  paint.name = "car:paint";
  patch(paint, {
    place: true,
    scan: true,
    seeps: true,
    pars: /* glsl */ `
      // Where the bodywork is a thin plane: the two wings.
      float wings(vec3 p) {
        return smoothstep(1.66, 1.78, p.z) * smoothstep(0.36, 0.3, p.y) + smoothstep(-1.55, -1.8, p.z) * smoothstep(0.3, 0.78, p.y);
      }
      // Below 0 black, above it white: a rising line along the flank, a black nose tip, black wing ends.
      float livery(vec3 p) {
        float flank = p.y - (0.3 + 0.055 * (p.z + 0.4) + 0.05 * smoothstep(-0.6, -1.9, p.z));
        float tip = 2.08 - p.z;
        float tail = p.z + 2.02;
        // The front wing, low and far forward: white planes between black ends and a black middle.
        float wing = min(abs(p.x) - 0.2, 0.56 - abs(p.x));
        return p.z > 1.72 && p.y < 0.33 && abs(p.x) > 0.17 ? wing : min(flank, min(tip * 0.8, tail));
      }`,
    body: /* glsl */ `
      float coat = livery(vCar);
      float soft = max(fwidth(coat), 0.0006);
      float white = smoothstep(-soft, soft, coat - 0.022);
      float line = smoothstep(-soft, soft, coat) * (1.0 - white);
      diffuseColor.rgb = mix(vec3(0.012) * vColor.r, diffuseColor.rgb, white);
      diffuseColor.rgb = mix(diffuseColor.rgb, uHue, line);`,
    emissive: "totalEmissiveRadiance += uHue * line * 0.7;",
  });
  const carbon = new MeshPhysicalMaterial({ color: new Color("#141416"), roughness: 0.5, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  carbon.name = "car:carbon";
  patch(carbon, { scan: true });
  return {
    paint,
    carbon,
    // The compound's ring round the sidewall, in the chapter's colour.
    tyre: patch(std("tyre", "#1b1b1d", 0.78), {
      wheel: true,
      place: true,
      body: /* glsl */ `
        float r = length(vCar.yz);
        float band = smoothstep(0.2145, 0.216, r) * (1.0 - smoothstep(0.2275, 0.229, r));
        band *= smoothstep(0.1, 0.12, abs(vCar.x));
        // Three gaps, so a turning wheel shows that it turns.
        band *= smoothstep(0.06, 0.09, abs(sin(atan(vCar.y, vCar.z) * 1.5)));
        diffuseColor.rgb = mix(diffuseColor.rgb, uHue, band * 0.9);`,
      emissive: "totalEmissiveRadiance += uHue * band * 0.12;",
    }),
    rim: patch(std("rim", "#8d8f94", 0.32, 1), { wheel: true }),
    metal: patch(std("metal", "#6d6a66", 0.4, 1), {}),
    disc: patch(std("disc", "#26221f", 0.5, 0.6), { emissive: "totalEmissiveRadiance += vec3(3.2, 0.55, 0.06) * uHeat;" }),
    belt: patch(std("belt", "#26262a", 0.9), { body: "diffuseColor.rgb = mix(diffuseColor.rgb, uHue * 0.5, 0.6);" }),
    mirror: patch(std("mirror", "#dddddd", 0.04, 1), {}),
    lamp: patch(std("lamp", "#300000", 0.4), { emissive: "totalEmissiveRadiance += vec3(6.0, 0.12, 0.05) * uLamp;", pars: "uniform float uLamp;" }),
  };
}

/** Places on the car that aren't parts of their own: the part each is on, and where on the car. */
export const SPOTS: Record<string, { part: string; at: Vec3 }> = {
  /** The onboard camera, in its housing over the airbox. */
  "onboard-camera": { part: "cover", at: [0, 1.06, -0.3] },
  /** The rim of the cockpit, by the driver's hands. */
  cockpit: { part: "tub", at: [-0.2, 0.56, 0.62] },
};

/** How far something is off its place, in the world: metres, and turned about its own middle. */
export type Nudged = { at: Vector3; turn: Quaternion };

export type Car = {
  group: Group;
  /** `apart`: the parts that stand away from their places (pins.ts lifts one), besides how far it is all `open`.
      `squat`: how far its tail sits down, 0–1. `sink`: how far the body has sunk on its wheels, in metres.
      `air`: how far it hangs in the air, 0–1. `hang`: how it floats, seen from `eye` at `time` (hover.ts).
      `nudged`: where the pointer has pushed one of its parts, or all of it ("car"), as the world's sides go (nudge.ts).
      `steer`: how far its front wheels are turned, in radians. `scan`: where the sheet of light stands, and how bright.
      `seep`: how much light comes through its paint. `round`: what each side of the studio gives off (lit.ts). */
  set(o: { at: Vec3; turn: number; open: number; apart: Record<string, Place>; squat: number; sink?: number; air?: number; hang?: Hang; eye?: Vec3; time?: number; nudged?: (name: string) => Nudged | undefined; steer?: number; roll: number; hue: Vec3; heat: number; lamp: number; scan: [x: number, power: number]; seep?: number; round?: readonly Vec3[] }): void;
  /** The parts it is made of. */
  readonly parts: readonly string[];
  /** Where a part's middle is now, in the world. */
  where(part: string, into?: Vector3): Vector3;
};

/** Dresses the loaded model. */
export function buildCar(model: Object3D): Car {
  const group = new Group();
  group.name = "car";
  const mats = materials();
  const LAMP = { value: 0 };
  const compile = mats.lamp.onBeforeCompile;
  mats.lamp.onBeforeCompile = (s, r) => {
    compile.call(mats.lamp, s, r);
    s.uniforms.uLamp = LAMP;
  };
  const parts = new Map<string, { node: Object3D; home: Vector3; facing: Quaternion; middle: Vector3 }>();
  model.updateMatrixWorld(true);
  const toModel = new Matrix4().copy(model.matrixWorld).invert();
  const v = new Vector3();
  model.traverse((o) => {
    // Each mesh is named for its part and what it is made of ("nose:paint"); the loader drops the colon from
    // its own name for it, and keeps the file's in userData.
    const kind = o instanceof Mesh ? (String(o.userData.name ?? "").split(":")[1] ?? "").split(".")[0] : "";
    if (!(o instanceof Mesh) || !mats[kind]) return;
    o.material = mats[kind];
    // Shadows fall from it, on itself, where the lamps throw any (rig.ts): from all of it but what is small, or inside.
    o.castShadow = kind === "paint" || kind === "carbon" || kind === "tyre";
    o.receiveShadow = true;
    if (kind !== "tyre" && kind !== "rim") light(o.geometry);
    let part: Object3D = o;
    while (part.parent && part.parent !== model && !(part.name in OPEN || part.name === "tub" || part.name === "suspension")) part = part.parent;
    if (kind === "paint" || kind === "tyre") {
      // Where each point lies on the car (on the wheel, for a tyre), whatever the file's own packing.
      const p = o.geometry.getAttribute("position");
      const m = kind === "tyre" ? new Matrix4().copy(part.matrixWorld).invert().multiply(o.matrixWorld) : toModel.clone().multiply(o.matrixWorld);
      const on = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(on, i * 3);
      if (!o.geometry.getAttribute("onCar")) o.geometry.setAttribute("onCar", new BufferAttribute(on, 3));
    }
    if (!parts.has(part.name)) parts.set(part.name, { node: part, home: part.position.clone(), facing: part.quaternion.clone(), middle: new Vector3() });
  });
  for (const [name, p] of parts) {
    let lo = new Vector3(Infinity, Infinity, Infinity);
    let hi = new Vector3(-Infinity, -Infinity, -Infinity);
    p.node.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox!.clone().applyMatrix4(new Matrix4().copy(p.node.matrixWorld).invert().multiply(o.matrixWorld));
      lo = lo.min(b.min);
      hi = hi.max(b.max);
    });
    p.middle.addVectors(lo, hi).multiplyScalar(0.5);
    // Of the four corners of the suspension, one stands for it.
    if (name === "suspension") p.middle.set(0.42, 0.33, 1.5);
  }
  group.add(model);
  const turn = new Quaternion();
  const spin = new Quaternion();
  const euler = new Euler();
  const middle = new Vector3();
  const step = new Vector3();
  const level = new Quaternion();
  const AXLE = new Vector3(1, 0, 0);
  const UPRIGHT = new Vector3(0, 1, 0);
  const axes = new Matrix4();
  const basis: [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()];
  return {
    group,
    parts: [...parts.keys()],
    set(o) {
      const { sink = 0, air = 0, hang = HELD, eye = [0, 0, 1], time = 0, steer = 0 } = o;
      // It levels out of its fall as it begins to float.
      const held = air * (1 - hang.free);
      const adrift = hang.free * o.open;
      group.position.set(o.at[0], o.at[1] - sink, o.at[2]);
      group.rotation.set(-0.016 * o.squat + NOSE * held, o.turn, LEAN * held);
      float(hang, eye, group.position, group.quaternion);
      const whole = o.nudged?.("car");
      if (whole) {
        middle.copy(MIDDLE).applyQuaternion(group.quaternion).add(group.position);
        group.position.sub(middle).applyQuaternion(whole.turn).add(middle).add(whole.at);
        group.quaternion.premultiply(whole.turn);
      }
      level.copy(group.quaternion).invert();
      // The wheels stay on the road as the body sinks, and hang from it in the air.
      const travel = sink - DROOP * air;
      SCAN.value.set(...o.scan);
      HUE.value.setRGB(...o.hue);
      HEAT.value = o.heat;
      SEEP.value = o.seep ?? 1;
      LAMP.value = o.lamp;
      SHUT.value = 1 - o.open;
      if (o.round) {
        axes.makeRotationFromQuaternion(group.quaternion).extractBasis(...basis);
        TO_CAR.value.setFromMatrix4(axes).transpose();
        turnedSides(o.round, basis.map((b) => b.toArray()) as unknown as [Vec3, Vec3, Vec3]).forEach((c, i) => ROUND.value[i].set(...c));
      }
      let i = 0;
      for (const [name, p] of parts) {
        i++;
        const [x, y, z] = away(name, o.open);
        p.node.position.set(p.home.x + x, p.home.y + y, p.home.z + z);
        p.node.quaternion.copy(p.facing);
        // The right-hand wheels are the left ones turned about, so they turn the other way.
        if (name.startsWith("wheel")) p.node.position.y += travel;
        if (steer && name.startsWith("wheel-front")) p.node.quaternion.premultiply(turn.setFromAxisAngle(UPRIGHT, steer));
        if (adrift > 0) {
          const own = loose(time, i, adrift);
          p.node.position.add(step.set(...own.shift));
          turn.setFromEuler(euler.set(...own.turn, "YXZ"));
          middle.copy(p.middle).applyQuaternion(p.node.quaternion).add(p.node.position);
          p.node.position.sub(middle).applyQuaternion(turn).add(middle);
          p.node.quaternion.premultiply(turn);
          const pushed = o.nudged?.(name);
          if (pushed) {
            // Out of the world's sides, into the car's.
            turn.copy(level).multiply(pushed.turn).multiply(group.quaternion);
            p.node.position.sub(middle).applyQuaternion(turn).add(middle).add(step.copy(pushed.at).applyQuaternion(level));
            p.node.quaternion.premultiply(turn);
          }
        }
        if (name.startsWith("wheel")) p.node.quaternion.multiply(spin.setFromAxisAngle(AXLE, name.endsWith("right") ? -o.roll : o.roll));
        const moved = o.apart[name];
        if (!moved) continue;
        turn.setFromEuler(euler.set(...moved.turn, "YXZ"));
        middle.copy(p.middle).applyQuaternion(p.node.quaternion).add(p.node.position);
        p.node.position.sub(middle).applyQuaternion(turn).add(middle).add(step.set(...moved.at));
        p.node.quaternion.premultiply(turn);
      }
    },
    where(name, into = new Vector3()) {
      const spot = SPOTS[name];
      const p = parts.get(spot?.part ?? name);
      if (!p) return into.copy(group.position);
      p.node.updateWorldMatrix(true, false);
      return (spot ? into.set(...spot.at).sub(p.home) : into.copy(p.middle)).applyMatrix4(p.node.matrixWorld);
    },
  };
}
