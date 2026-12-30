import { BufferAttribute, BufferGeometry, CustomBlending, Group, OneFactor, Points, ShaderMaterial, SrcAlphaFactor, ZeroFactor } from "three";
import { pit } from "../../content";
import { chapterAt, panelFrom, SPANS, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";
import { passageAt } from "../look/passage";
import { projectAt } from "../projects";
import { rng } from "../random";
import { AIR, KEEP, VEIL } from "./air";
import { pixelsHigh } from "./dots";
import { SCATTER, SCATTERS } from "./scatter";
import { HUES, PIT_HUES } from "./sets";

/* What is round the car for each project: particles, and nothing else, in a shape that does what the project does.
   They fly into it as the camera comes, and apart again as it goes. No scenery is modelled here, by decision: what
   particles can't show wants a real model. They come after the lap's first chapter, in a chunk of their own: without
   them the car stands in the dark, as at the grid. */

export type Place = { id: string; stop: StopId; /** Where it stands in its stop, in screens. */ from: number; to: number };
export const PLACES: Place[] = [
  ...(["f1-simulator", "lap-delta", "vehicle-counter"] as const).map((id) => ({ id, stop: id, from: 0, to: SPANS[id] })),
  ...pit.map((p, k) => ({ id: p.id, stop: "pit-lane" as const, from: panelFrom("pit-lane", 2 * k), to: panelFrom("pit-lane", 2 * k + 2) })),
];

/** How much of each is there at lap progress t, 0–1. One that takes another's place while the car stands still does so
    in the dark inside the car. */
export function placesAt(t: number): Record<string, number> {
  const way = passageAt(t);
  const { index, local } = chapterAt(t);
  const here = PLACES.findIndex((p) => p.stop === "pit-lane");
  const lane = PLACES.slice(0, here).length + 1;
  const project = index < lane ? 0 : index > lane ? pit.length - 1 : projectAt(local);
  return Object.fromEntries(
    PLACES.map((p, i) => {
      const set = way.sets.find((s) => s.id === p.stop);
      if (!set || (p.stop === "pit-lane" && i - here !== project)) return [p.id, 0];
      // One the car drives into comes up round it as it stops: it would have to go through it else.
      return [p.id, (1 - way.inside) * Math.min(1, Math.max(0, 1 - set.z / 5))];
    }),
  );
}

const times = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];
const WARM: Vec3 = [1, 0.66, 0.34];
const COOL: Vec3 = [0.72, 0.86, 1];
const WHITE: Vec3 = [1, 0.96, 0.9];
const RED: Vec3 = [1, 0.07, 0.04];
const TURN = Math.PI * 2;
/** A place on the ring round the car, `turn` radians from its nose. */
const ring = (turn: number, far: number, y: number): Vec3 => [far * Math.sin(turn), y, far * Math.cos(turn)];

type Particle = {
  at: Vec3;
  /** Its light. */
  tint: Vec3;
  /** How large it is (m). */
  size: number;
  /** How it goes: round the car (radians a second), or along x or z (m/s), coming again after `span` metres. */
  goes?: { round?: number; x?: number; z?: number; span?: number };
  /** With how much of the project's own drawing it lights, 0–1. */
  when?: number;
  /** Till then it is adrift, up to this far from its place (m). */
  adrift?: number;
};
type Make = (n: number, next: () => number) => Particle[];
const many = (n: number, one: (i: number) => Particle) => Array.from({ length: n }, (_, i) => one(i));

/** The race simulator: the same race, run again and again. Each loop round the car is one run of it, its cars drawn
    as comets, no two at the same speed. */
const races: Make = (n, next) => {
  const hue = HUES["f1-simulator"];
  const runs = 6;
  const cars = Array.from({ length: runs * 3 }, (_, i) => {
    const run = i % runs;
    return { run, turn: next() * TURN, speed: 0.34 + 0.2 * next(), light: next() < 0.3 ? WHITE : hue };
  });
  return many(n, (i) => {
    const { run, turn, speed, light } = cars[i % cars.length];
    const far = 6.6 + (run % 4) * 1.35;
    // Close behind the car there are many, and fewer further back.
    const back = next() ** 2.2;
    const lift = 0.18 + 0.77 * run + 0.05 * (next() - 0.5) * (1 + 6 * back);
    return { at: ring(turn - back * 1.5, far + 0.22 * back * (next() - 0.5), lift), tint: times(light, 1.15 * (1 - back) ** 2 + 0.07), size: 0.045 * (1 - back) + 0.016, goes: { round: speed } };
  });
};

/** Lap Delta: a wind tunnel, where a tenth of a second is looked for. Its smoke goes by in lines, and parts round the car. */
const smoke: Make = (n, next) => {
  const hue = HUES["lap-delta"];
  const lines = Array.from({ length: 32 }, (_, i) => ({ x: ((i % 8) - 3.5) * 1.6 + 0.4 * (next() - 0.5), y: 0.28 + Math.floor(i / 8) * 0.95 + 0.25 * next(), light: next() < 0.22 ? times(COOL, 1.5) : hue, puff: next() * 30, speed: 6 + 1.6 * next() }));
  return many(n, (i) => {
    const l = lines[i % lines.length];
    // Each line in puffs, thick at the front.
    const puff = Math.floor(next() * 4) * 7.5;
    const back = next() ** 1.6;
    const thin = 0.012 + 0.05 * back;
    return { at: [l.x + thin * (next() - 0.5), l.y + thin * (next() - 0.5), ((l.puff + puff + back * 6.4) % 30) - 15], tint: times(l.light, 1.5 * (1 - back) + 0.1), size: 0.014 + 0.018 * next(), goes: { z: -l.speed, span: 30 } };
  });
};

/** The vehicle counter: traffic at night, as a long exposure sees it, and the lights of a town far behind it. */
const traffic: Make = (n, next) => {
  const roads = [
    ...[8.2, 9.6, 13.2, 14.6, -8.4, -9.8, -13.4, -14.8].map((far) => ({ along: "x" as const, far })),
    ...[5.7, 7, 12.4, -5.7, -7, -12.4].map((far) => ({ along: "z" as const, far })),
  ];
  const cars = Array.from({ length: roads.length * 2 }, (_, i) => {
    const road = roads[i % roads.length];
    const way = i % roads.length % 2 ? 1 : -1;
    return { ...road, way, from: (Math.floor(i / roads.length) + 0.7 * next()) * 20, speed: 4.2 + (i % roads.length) * 0.24, high: next() < 0.2 ? 1.1 : 0.62 };
  });
  return many(n, (i) => {
    if (i % 8 === 0) {
      const far = 14 + 7 * next();
      const lit = 0.25 + next() ** 3;
      return { at: ring(next() * TURN, far, 0.6 + 6.5 * next() ** 1.6), tint: times(next() < 0.62 ? WARM : next() < 0.5 ? COOL : HUES["vehicle-counter"], 0.5 * lit), size: 0.09 + 0.24 * next() ** 2 };
    }
    const c = cars[i % cars.length];
    const back = next() ** 2.4 * 6.5;
    const side = (next() < 0.5 ? -0.62 : 0.62) + 0.05 * (next() - 0.5);
    // It comes with white lights, and goes with red ones.
    const light = c.way > 0 ? RED : WHITE;
    const where = ((c.from - c.way * back + 80) % 40) - 20;
    const across = c.far + side;
    const y = c.high + 0.04 * (next() - 0.5);
    const goes = c.speed * c.way;
    return { at: c.along === "x" ? [where, y, across] : [across, y, where], tint: times(light, 3.2 * Math.exp(-back * 0.75) + 0.1), size: 0.035 + 0.05 * Math.exp(-back * 2), goes: c.along === "x" ? { x: goes, span: 40 } : { z: goes, span: 40 } };
  });
};

/** Whether a dot of a mark, five wide and eleven high, is one of an exclamation mark's. */
const warns = (x: number, y: number) => x > 0 && x < 4 && (y > 4 || y < 3) && !(y > 4 && y < 7 && x !== 2);
/** The scam detector: a wall of small quiet dots, a message's letters; and out of it, one with each of the five warning
    signs the tool finds, the marks that say so. */
const signs: Make = (n, next) => {
  const hue = PIT_HUES[0];
  const out: Particle[] = [];
  const marks = 10;
  for (let m = 0; m < marks; m++)
    for (let x = 0; x < 5; x++)
      for (let y = 0; y < 11; y++) {
        if (!warns(x, y)) continue;
        const turn = ((m + 0.5) / marks) * TURN + (x - 2) * 0.021;
        for (let k = 0; k < 3; k++) out.push({ at: ring(turn + 0.007 * (next() - 0.5), 8.4 + 0.12 * next(), 0.8 + (m % 3) * 0.8 + y * 0.175 + 0.05 * (next() - 0.5)), tint: times(m % 5 === 2 ? [1, 0.5, 0.62] : [0.92, 0.72, 1], 1.5), size: 0.045, when: 0.14 + (m % 5) * 0.16, adrift: 2.6 });
      }
  const rows = 13;
  const left = n - out.length;
  for (let i = 0; i < left; i++) {
    const row = i % rows;
    const turn = (Math.floor(i / rows) / Math.floor(left / rows)) * TURN;
    // Words, with gaps between them.
    if (Math.sin(turn * 61 + row * 2.4) + Math.sin(turn * 23 + row * 5.1) < -0.5) continue;
    out.push({ at: ring(turn, 9.4 + 0.35 * Math.sin(turn * 5 + row * 0.3), 0.2 + row * 0.42), tint: times(hue, 0.8 + 0.7 * next()), size: 0.027 });
  }
  return out;
};

/** Resume Analyzer: a pillar for each skill a posting names. Those found fill up with light; those missing stay a few
    red dots adrift. */
const skills: Make = (n, next) => {
  const hue = PIT_HUES[1];
  const pillars = 20;
  const each = Math.floor(n / pillars);
  return many(each * pillars, (i) => {
    const p = i % pillars;
    const missing = p % 5 === 3;
    const turn = ((p + 0.5) / pillars) * TURN;
    const high = Math.floor(i / pillars) / each;
    const tall = missing ? 3.4 : 2.2 + 2.4 * Math.abs(Math.sin(p * 2.1));
    const round_ = next() * TURN;
    const [x, , z] = ring(turn, 7.4 + (p % 2) * 1.5, 0);
    const wide = missing ? 0.4 * Math.sqrt(next()) : 0.26;
    const y = 0.06 + high * tall;
    return missing
      ? { at: [x + wide * Math.cos(round_), y, z + wide * Math.sin(round_)], tint: times([1, 0.22, 0.12], next() < 0.3 ? 1.3 : 0.05), size: 0.03, adrift: 0.5 }
      : { at: [x + wide * Math.cos(round_), Math.round(y / 0.11) * 0.11 + 0.03, z + wide * Math.sin(round_)], tint: times(next() < 0.12 ? WHITE : hue, 0.9 + 0.8 * high), size: 0.03, when: 0.1 + 0.75 * high, adrift: 0.14 };
  });
};

/** StockPredict: one line up to today, and past it every way it could go on. It draws a guess, not a price: the line is
    made up. */
const guesses: Make = (n, next) => {
  const hue = PIT_HUES[2];
  const walk = [2.3];
  for (let i = 1; i < 90; i++) walk.push(Math.min(3.4, Math.max(1.2, walk[i - 1] + 0.42 * (next() - 0.5))));
  const y = (k: number) => {
    const i = Math.min(88, Math.floor(k * 89));
    return walk[i] + (walk[i + 1] - walk[i]) * (k * 89 - i);
  };
  // Today is where the camera looks, past the rear wing.
  const [first, today, last] = [-3.4, -0.25, 1.9];
  const ways = Array.from({ length: 18 }, () => ({ rise: (next() + next() + next() - 1.5) * 1.9, bend: 0.5 * (next() - 0.5), turn: next() * 6 }));
  // Half as many as elsewhere: they are all in one place.
  return many(Math.floor(n / 2), (i) => {
    const far = 8 + 0.03 * (next() - 0.5);
    if (i % 5 < 2) {
      const k = next();
      return { at: ring(first + (today - first) * k, far, y(k) + 0.02 * (next() - 0.5)), tint: times(WHITE, 0.45 + 1.4 * k * k), size: 0.034, when: 0.02 + 0.45 * k, adrift: 0.12 };
    }
    const w = ways[i % ways.length];
    const k = next();
    const end = walk[89] + w.rise * k ** 0.8 + w.bend * Math.sin(k * 5 + w.turn) * k;
    return { at: ring(today + (last - today) * k, far + 1.6 * k * Math.sin(w.turn), Math.max(0.05, end)), tint: times(hue, 1.7 * (1 - k) + 0.2), size: 0.024, when: 0.5 + 0.45 * k, adrift: 0.6 };
  });
};

const SHAPES: Make[] = [races, smoke, traffic, signs, skills, guesses];
/** How many particles a place has. */
const COUNT = { full: 4600, light: 1600 };

export type Shape = { position: Float32Array; tint: Float32Array; goes: Float32Array; does: Float32Array };
export function shape(id: string, light: boolean): Shape {
  const i = PLACES.findIndex((p) => p.id === id);
  const all = SHAPES[i](light ? COUNT.light : COUNT.full, rng(17 + 6 * i + (light ? 1 : 0)));
  // Fewer of them, so each gives more light.
  const more = light ? 1.5 : 1;
  const kinds = rng(3);
  return {
    position: new Float32Array(all.flatMap((p) => p.at)),
    tint: new Float32Array(all.flatMap((p) => times(p.tint, more))),
    goes: new Float32Array(all.flatMap((p) => [p.goes?.round ?? 0, p.goes?.x ?? 0, p.goes?.z ?? 0, p.goes?.span ?? 1])),
    does: new Float32Array(all.flatMap((p) => [p.when ?? 0, p.adrift ?? 0, p.size, kinds()])),
  };
}

/** `parts`: the car parts them, 0 or 1. */
function material(parts: number): ShaderMaterial {
  return new ShaderMaterial({
    name: "set:place",
    transparent: true,
    depthWrite: false,
    // Added to the picture, but not to its alpha.
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms: { ...AIR, ...SCATTER, uParts: { value: parts }, uNear: { value: parts ? [3.6, 6.5] : [1.8, 4] }, uSolid: { value: 0 }, uShade: { value: 1 }, uTime: { value: 0 }, uHead: { value: 0 }, uHeight: { value: 900 }, uKeep: { value: [0, 0] } },
    vertexShader: /* glsl */ `
      attribute vec3 tint;
      attribute vec4 goes, does;
      uniform vec2 uNear;
      uniform float uParts, uSolid, uShade, uTime, uHead, uHeight;
      varying vec3 vLight;
      varying float vSoft;
      ${VEIL}
      ${KEEP}
      ${SCATTERS}
      void main() {
        vec3 p = position;
        float a = goes.x * uTime;
        p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
        // The loops are a circuit's, not a circle's.
        if (goes.x != 0.0) {
          float at = atan(p.x, p.z);
          p.xz *= 1.0 + 0.1 * sin(2.0 * at + 0.6) + 0.06 * sin(3.0 * at + 1.9);
        }
        if (goes.y != 0.0) p.x = mod(p.x + goes.y * uTime + 0.5 * goes.w, goes.w) - 0.5 * goes.w;
        if (goes.z != 0.0) p.z = mod(p.z + goes.z * uTime + 0.5 * goes.w, goes.w) - 0.5 * goes.w;
        if (uParts > 0.0) {
          // Round the car as air goes: out of its way, further where it is wide, and unsteady behind it.
          vec2 off = vec2(p.x, p.y - 0.12);
          float body = 0.95 * smoothstep(3.3, 1.4, p.z) * smoothstep(-3.6, -1.9, p.z);
          float r = max(length(off), 0.01);
          p.xy = vec2(0.0, 0.12) + off / r * sqrt(r * r + body * body);
          float wake = smoothstep(-2.0, -7.0, p.z) * exp(-0.35 * r * r);
          p.xy += wake * 0.42 * vec2(sin(p.z * 1.7 + uTime * 2.1 + r * 5.0), cos(p.z * 1.3 - uTime * 1.7 + r * 4.0));
        }
        float lit = does.x > 0.0 ? smoothstep(does.x - 0.05, does.x + 0.05, uHead) : 1.0;
        vec3 way = vec3(sin(does.w * 91.0), 0.6 * sin(does.w * 47.0), cos(does.w * 73.0));
        // Adrift till it is called; and all of them come from further out, and go back there.
        p += way * does.y * (1.0 - lit) * (0.75 + 0.25 * sin(uTime * 0.7 + does.w * 40.0));
        float away = 1.0 - uSolid;
        p += (way * 1.4 + vec3(normalize(p.xz + 0.001) * 1.8, 0.0).xzy) * away * away;
        p += 0.03 * way * sin(uTime * (0.6 + does.w) + does.w * 60.0);
        p = blasted(p, does.w);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = max(-mv.z, 0.01);
        float scale = projectionMatrix[1][1] * uHeight * 0.5 / d;
        // Near the lens it is out of focus, and very near it is not there: nothing pops in or out.
        float blur = clamp(1.2 / d - 0.16, 0.0, 0.3) * 0.05;
        float size = does.z + blur;
        gl_PointSize = clamp(2.0 * size * scale, 1.5, 64.0);
        gl_Position = scattered(projectionMatrix * mv, does.w);
        vSoft = blur / size;
        float there = smoothstep(uNear.x, uNear.y, d) * (1.0 - veil(length(mv.xyz))) * step(0.0, p.y);
        // What would be under a pixel and a half gives as much less light.
        float small = min(1.0, 2.0 * size * scale / 1.5);
        vLight = tint * mix(does.y > 0.0 ? 0.45 : 1.0, 1.0, lit) * there * small * uSolid * uShade * mix(1.0, 0.3, vSoft) * mix(1.0, keep(gl_Position), 0.9);
        if (max(vLight.r, max(vLight.g, vLight.b)) < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vLight;
      varying float vSoft;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float spot = exp(-r * r * 4.0) * (1.0 - smoothstep(0.8, 1.0, r));
        gl_FragColor = vec4(vLight * mix(spot, 1.0 - smoothstep(0.75, 1.0, r), vSoft), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

export type Moment = {
  t: number;
  time: number;
  /** Seconds since the last frame; undefined when time stands still, or the lap was cut to here. */
  dt: number | undefined;
  /** How much of the project's drawing on the car is drawn, 0–1. */
  head: number;
  keep: [number, number];
  shade: number;
};
export type Places = {
  readonly all: readonly { id: string; stop: StopId; group: Group }[];
  /** One place, to stand on its stop's set. */
  of(id: string): { group: Group; readonly solid: number } | undefined;
  set(m: Moment): void;
};

/** How long one takes to give way to the next, in seconds: about as long as the camera's swing. */
const CHANGE = 0.5;

export function buildPlaces(light: boolean): Places {
  const made = PLACES.map((place) => {
    const { position, tint, goes, does } = shape(place.id, light);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("tint", new BufferAttribute(tint, 3));
    geometry.setAttribute("goes", new BufferAttribute(goes, 4));
    geometry.setAttribute("does", new BufferAttribute(does, 4));
    const points = new Points(geometry, material(place.id === "lap-delta" ? 1 : 0));
    points.name = `place:${place.id}`;
    points.frustumCulled = false;
    points.renderOrder = 2;
    const { material: m } = points;
    points.onBeforeRender = (renderer) => {
      m.uniforms.uHeight.value = pixelsHigh(renderer);
      m.uniformsNeedUpdate = true;
    };
    const group = new Group();
    group.add(points);
    group.visible = false;
    return { ...place, group, uniforms: points.material.uniforms, solid: 0 };
  });
  return {
    all: made,
    of: (id) => made.find((p) => p.id === id),
    set({ t, time, dt, head, keep, shade }) {
      const want = placesAt(t);
      for (const p of made) {
        const to = want[p.id];
        // In the pit lane they change in time, as the camera swings; else with the scroll.
        const step = dt === undefined || p.stop !== "pit-lane" ? Infinity : dt / CHANGE;
        p.solid += Math.min(step, Math.max(-step, to - p.solid));
        p.group.visible = p.solid > 0;
        if (!p.group.visible) continue;
        const u = p.uniforms;
        u.uSolid.value = p.solid;
        u.uShade.value = shade;
        u.uTime.value = time;
        u.uHead.value = to > 0 ? head : 1;
        u.uKeep.value = keep;
      }
    },
  };
}
