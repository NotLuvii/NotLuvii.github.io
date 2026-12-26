import { CircleGeometry, CylinderGeometry, Group, type IUniform, Mesh, PlaneGeometry, RingGeometry, type ShaderMaterial } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { pit } from "../../content";
import { chapterAt, panelFrom, SPANS, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";
import { passageAt } from "../look/passage";
import { projectAt } from "../projects";
import { rng } from "../random";
import { Kit, monitorMaterial, placeMaterial } from "./kit";
import { HUES } from "./sets";

/* Each project in a place of its own, round the car: the one where the car would do what the project does. All of it
   is close, seen by the light on it, and goes into black a few metres on. They come after the lap's first chapter, in
   a chunk of their own: without them the car stands in the dark, as at the grid. */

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

/** How much of the traffic is on the road across, 0–1: it is clear by the time the car drives over it. */
export function crossing(t: number): number {
  const z = passageAt(t).sets.find((s) => s.id === "vehicle-counter")?.z ?? 0;
  return Math.min(1, Math.max(0, 1 - Math.abs(z) / 4));
}

const times = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];
const WARM: Vec3 = [1, 0.72, 0.42];
const COOL: Vec3 = [0.75, 0.88, 1];
const steps = (from: number, to: number, by: number) => Array.from({ length: Math.floor((to - from) / by + 1.0001) }, (_, i) => from + i * by);
/** A place on the ring round the car, `turn` degrees from its nose, and the turn that faces the car from there. */
const round = (turn: number, far: number): { at: Vec3; turn: number } => ({ at: [far * Math.sin((turn * Math.PI) / 180), 0, far * Math.cos((turn * Math.PI) / 180)], turn: (turn * Math.PI) / 180 + Math.PI });

const ringOnFloor = (inner: number, outer: number) => new RingGeometry(inner, outer, 64).rotateX(-Math.PI / 2).translate(0, 0.012, 0);
/** One of the fan's blades, set at a slant. */
const bladeAt = (turn: number) => new PlaneGeometry(0.62, 2.25, 1, 4).rotateY(0.65).translate(0, 1.62, 0).rotateZ(turn);
const hub = () => new CylinderGeometry(0.55, 0.62, 0.5, 24).rotateX(Math.PI / 2);
const tread = () => new CylinderGeometry(0.335, 0.335, 0.34, 22, 1, true).rotateX(Math.PI / 2);

type Built = { mesh: Mesh; material: ShaderMaterial; group: Group; also?(time: number): void; show?(picture: IUniform): void };
function built(id: string, kit: Kit, material: ShaderMaterial, group = new Group()): Built {
  const mesh = kit.mesh(`place:${id}`, material);
  group.add(mesh);
  return { mesh, material, group };
}

/** The race simulator: a circuit at night, with the grandstand full. */
function circuit(light: boolean): Built {
  const hue = HUES["f1-simulator"];
  const kit = new Kit();
  const random = rng(5);
  for (const side of [-1, 1]) {
    // Kerbs, a rail, and the fence behind it.
    steps(-17, 23, 1).forEach((z, i) => kit.box([0.85, 0.05, 0.97], [side * 4.9, 0.025, z], { skin: i % 2 ? [0.8, 0.8, 0.78] : times(hue, 0.9) }));
    for (const y of [0.38, 0.68, 0.98]) kit.box([0.07, 0.2, 42], [side * 7.2, y, 3], { skin: 0.5 });
    for (const z of steps(-17, 23, 2)) kit.box([0.1, 1.1, 0.1], [side * 7.3, 0.55, z], { skin: 0.2 });
    for (const z of steps(-17, 23, 4)) {
      kit.pole([side * 7.6, 0, z], [side * 7.6, 3.3, z], 0.04, { skin: 0.4 });
      kit.pole([side * 7.6, 3.3, z], [side * 7.1, 4.1, z], 0.04, { skin: 0.4 });
    }
    for (const y of steps(1.35, 3.3, light ? 0.65 : 0.39)) kit.box([0.014, 0.014, 42], [side * 7.6, y, 3], { skin: 0.55 });
    // The boards along the rail.
    for (const z of steps(-14, 20, 4)) kit.box([0.04, 0.09, 3.1], [side * 7.12, 1.2, z], { skin: 0.1, glow: times(hue, 0.9) });
    // Floodlights.
    for (const z of steps(-10, 22, 10.6)) {
      const x = side * (side > 0 ? 8.3 : 9);
      kit.pole([x, 0, z], [x, 7, z], 0.09, { skin: 0.25 });
      kit.in([x, 7, z], side > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
        kit.box([1.9, 1, 0.16], [0, 0.2, -0.1], { skin: 0.12 });
        for (const lx of [-0.69, -0.23, 0.23, 0.69]) for (const ly of [-0.03, 0.43]) kit.disc(0.18, [lx, ly, 0.02], { glow: times(WARM, 6) });
      });
    }
  }
  // The stand on its left, and who is in it: a few with their phones up.
  const tiers = light ? 7 : 10;
  for (let i = 0; i < tiers; i++) {
    const [x, y] = [9 + i * 0.8, 0.55 + i * 0.4];
    kit.box([0.78, 0.4, 40], [x + 0.4, y, 3], { skin: 0.3 });
    for (const z of steps(-16.6, 22.6, light ? 0.95 : 0.52)) {
      if (random() < 0.2) continue;
      const tone = 0.1 + 0.5 * random() ** 2;
      const tall = 0.52 + 0.24 * random();
      const at: Vec3 = [x + 0.3, y + 0.2 + tall / 2, z + 0.2 * random()];
      kit.in(at, -Math.PI / 2, () => {
        const coat: Vec3 = random() < 0.16 ? times(hue, tone) : [tone, tone * 0.95, tone * 0.9];
        // Shoulders, and what is under them; and a head, not quite over the middle.
        kit.add(new CircleGeometry(0.19, light ? 5 : 8, 0, Math.PI).scale(1, 0.8, 1).translate(0, 0, 0), { skin: coat });
        kit.pane(0.38, tall * 0.5, [0, -tall * 0.25, 0], { skin: times(coat, 0.8) });
        kit.disc(0.095, [0.05 * (random() - 0.5), 0.23, 0.02], { skin: times([0.75, 0.55, 0.45], tone) }, light ? 6 : 9);
        if (random() < 0.1) kit.pane(0.05, 0.08, [0.1, tall * 0.3, 0.05], { glow: times(COOL, 5), when: -0.1 - 0.9 * random() });
      });
    }
  }
  return built("f1-simulator", kit, placeMaterial(hue, { at: [2, 7.5, 3], color: times(WARM, 14) }));
}

/** Lap Delta: a wind tunnel, where a tenth of a second is looked for. */
function tunnel(light: boolean): Built {
  const hue = HUES["lap-delta"];
  const kit = new Kit();
  const outline: [number, number][] = [[-7.6, 0], [-7.6, 3.5], [-5.5, 5.6], [5.5, 5.6], [7.6, 3.5], [7.6, 0]];
  const sides = outline.slice(1).map(([x, y], i) => {
    const [px, py] = outline[i];
    return { mid: [(x + px) / 2, (y + py) / 2] as const, long: Math.hypot(x - px, y - py), lean: Math.atan2(y - py, x - px) };
  });
  const slab = (wide: number, thick: number, deep: number, s: (typeof sides)[number], z: number, inward: number, look: Parameters<Kit["box"]>[2]) => {
    const [nx, ny] = [Math.sin(s.lean), -Math.cos(s.lean)];
    kit.pole([s.mid[0] + nx * inward - (Math.cos(s.lean) * wide) / 2, s.mid[1] + ny * inward - (Math.sin(s.lean) * wide) / 2, z], [s.mid[0] + nx * inward + (Math.cos(s.lean) * wide) / 2, s.mid[1] + ny * inward + (Math.sin(s.lean) * wide) / 2, z], Math.max(thick, deep) / 2, look, 4);
  };
  steps(-9.6, 14, 2.6).forEach((z) => {
    for (const s of sides) {
      slab(s.long, 0.24, 0.24, s, z, 0, { skin: 0.45 });
      // A line of light set into each frame.
      slab(s.long * 0.94, 0.03, 0.03, s, z, 0.17, { glow: times(hue, 1.5) });
    }
    // The walls between two of them, in plates.
    if (z < 13)
      for (const side of [-1, 1])
        for (const [y, h] of [[0.6, 1.1], [1.76, 1.1], [2.92, 1.1]]) kit.box([0.05, h, 2.28], [side * 7.66, y, z + 1.3], { skin: 0.22 });
  });
  // The wall the fan is in.
  kit.in([0, 2.35, -10.4], 0, () => {
    kit.ring(2.95, 8, [0, 0, 0], { skin: 0.18 }, 48);
    kit.ring(2.8, 3.0, [0, 0, 0.12], { skin: 0.6 }, 48);
    kit.ring(2.97, 3.03, [0, 0, 0.16], { glow: times(hue, 2.6) }, 48);
    // The light behind it, that its blades cut.
    kit.disc(2.9, [0, 0, -1.7], { glow: times(hue, 0.34) }, 40);
    kit.ring(1.5, 2.3, [0, 0, -1.6], { glow: [0.25, 0.42, 0.85] }, 40);
    // Its guard.
    for (const r of [0.9, 1.6, 2.3]) kit.ring(r - 0.012, r + 0.012, [0, 0, 0.3], { skin: 0.7 }, 40);
    for (let i = 0; i < 6; i++) kit.pole([0, 0, 0.3], [2.85 * Math.cos((i * Math.PI) / 3), 2.85 * Math.sin((i * Math.PI) / 3), 0.3], 0.018, { skin: 0.7 });
  });
  // The plate the car stands on, marked in degrees.
  kit.add(ringOnFloor(3.05, 3.09), { skin: 0.3, glow: times(hue, 0.25) });
  for (let a = 0; a < 360; a += light ? 15 : 5) {
    const [s, c] = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)];
    const l = a % 45 ? 0.12 : 0.3;
    kit.box([0.018, 0.006, l], [s * (3.16 + l / 2), 0.012, c * (3.16 + l / 2)], { skin: 0.3, glow: times(hue, a % 45 ? 0.3 : 0.9) }, (a * Math.PI) / 180);
  }
  const material = placeMaterial(hue, { at: [0, 5.2, 0], color: times(COOL, 9) });
  const place = built("lap-delta", kit, material);
  const blades = new Kit();
  for (let i = 0; i < 9; i++) {
    blades.add(bladeAt((i * 2 * Math.PI) / 9), { skin: 0.35 });
  }
  blades.add(hub(), { skin: 0.5 });
  const fan = blades.mesh("place:fan", material);
  fan.position.set(0, 2.35, -10.9);
  place.group.add(fan);
  return { ...place, also: (time) => void (fan.rotation.z = -time * 2.4) };
}

/** The vehicle counter: a wet street, with traffic on the road across it. */
function street(light: boolean): Built {
  const hue = HUES["vehicle-counter"];
  const kit = new Kit();
  const random = rng(9);
  // The road's own paint.
  for (const x of [-2.9, 2.9]) for (const z of steps(-16, 1.5, 3.2)) kit.box([0.13, 0.006, 1.7], [x, 0.012, z], { skin: 0.95 });
  kit.box([7.6, 0.006, 0.32], [0, 0.012, 3.35], { skin: 0.95 });
  for (const x of steps(-5.6, 5.6, 0.93)) kit.box([0.48, 0.006, 2.3], [x, 0.012, 5.2], { skin: 0.95 });
  for (const side of [-1, 1]) {
    for (const [z, l] of [[-7.5, 24], [18.5, 9]]) {
      kit.box([0.26, 0.12, l], [side * 6.7, 0.06, z], { skin: 0.55 });
      kit.box([4.4, 0.11, l], [side * 9.05, 0.055, z], { skin: 0.16 });
    }
    // Street lamps, and what they stand under.
    for (const z of [-13, -5.5, 2, 15.5]) {
      const x = side * 7.3;
      kit.pole([x, 0, z], [x, 4.5, z], 0.055, { skin: 0.35 });
      kit.pole([x, 4.5, z], [x - side * 1.1, 4.86, z], 0.035, { skin: 0.35 });
      kit.box([0.62, 0.07, 0.24], [x - side * 1.35, 4.84, z], { skin: 0.2 });
      kit.box([0.5, 0.02, 0.17], [x - side * 1.35, 4.795, z], { glow: times(WARM, 7) });
    }
    // The fronts of the houses: some windows lit, and the shops under them.
    let z = -19;
    while (z < 22) {
      const wide = 4.4 + 3 * random();
      const high = 5 + 5 * random();
      const middle = z + wide / 2;
      if (Math.abs(middle - 11) > 3.4)
        kit.in([side * 11.4, 0, middle], (-side * Math.PI) / 2, () => {
          kit.box([wide - 0.15, high, 0.3], [0, high / 2, -0.2], { skin: 0.1 + 0.08 * random() });
          const warm = random() < 0.6 ? WARM : COOL;
          kit.pane(wide * 0.7, 1.6, [0, 1.15, 0.02], { skin: 0.1, glow: times(warm, 0.2 + 0.3 * random()) });
          for (const x of steps(-wide * 0.35, wide * 0.36, wide * 0.175)) kit.box([0.05, 1.65, 0.05], [x, 1.15, 0.05], { skin: 0.08 });
          kit.box([wide * 0.74, 0.3, 0.12], [0, 2.2, 0.06], { skin: 0.2, glow: random() < 0.4 ? times(hue, 0.7) : [0, 0, 0] });
          for (const y of steps(3.1, high - 0.8, 1.35)) for (const x of steps(-wide / 2 + 0.75, wide / 2 - 0.6, 1.15)) kit.pane(0.62, 0.86, [x, y, 0.02], { skin: 0.25, glow: random() < 0.34 ? times(random() < 0.7 ? WARM : COOL, 0.25 + 0.6 * random()) : [0, 0, 0] });
        });
      z += wide;
    }
  }
  // The junction's lights: green this way.
  for (const [x, z, turn] of [[-6.95, 3.9, Math.PI], [6.95, 3.9, Math.PI], [-6.95, 6.9, 0], [6.95, 6.9, 0]]) {
    kit.pole([x, 0, z], [x, 2.3, z], 0.045, { skin: 0.3 });
    kit.in([x, 2.75, z], turn, () => {
      kit.box([0.34, 0.95, 0.2], [0, 0, 0], { skin: 0.1 });
      ([[0.3, [1, 0.05, 0.03]], [0, [1, 0.5, 0.05]], [-0.3, [0.1, 1, 0.42]]] as [number, Vec3][]).forEach(([y, c], i) => kit.disc(0.115, [0, y, 0.11], { glow: times(c, i === 2 ? 5 : 0.03) }, 18));
    });
  }
  // The traffic it counts, on the road across, before the car and behind it.
  const roads: [z: number, speed: number][] = [[9.7, 5.2], [12.2, -6.4], [-13.6, 5.6], [-16, -4.8]];
  for (const [z, speed] of roads)
    for (let i = 0; i < (light ? 3 : 5); i++) {
      const goes = { from: i * (light ? 18 : 11) + 5 * random(), speed };
      const f = Math.sign(speed);
      const big = i % 4 === 2;
      const [l, h] = big ? [7, 2.7] : [4.1, 0.8];
      const paint = 0.35 + 0.5 * random();
      kit.box([l, h, 1.7], [0, 0.32 + h / 2, z], { skin: paint, goes });
      if (!big) kit.box([l * 0.52, 0.52, 1.5], [-f * 0.2, 1.36, z], { skin: 0.12, goes });
      else for (const x of steps(-2.9, 2.9, 0.98)) for (const s of [-1, 1]) kit.box([0.8, 0.8, 0.02], [x, 2.1, z + s * 0.86], { glow: times(WARM, 0.55), goes });
      for (const s of [-0.62, 0.62]) {
        kit.box([0.1, 0.17, 0.34], [(f * l) / 2, 0.72, z + s], { glow: times([1, 0.94, 0.82], 9), goes });
        kit.box([0.1, 0.14, 0.38], [(-f * l) / 2, 0.8, z + s], { glow: [5, 0.12, 0.06], goes });
      }
    }
  return built("vehicle-counter", kit, placeMaterial(hue, { at: [0, 5.2, 4], color: times(WARM, 13) }));
}

/** Whether a dot of a warning panel, eight wide and ten high, is one of its exclamation mark's. */
const warns = (x: number, y: number) => (x === 3 || x === 4) && (y < 2 || y > 3);
/** The scam detector: the light panels that warn a driver, along the fence. One comes on with each of the five warning
    signs the tool finds. */
function warnings(light: boolean): Built {
  const hue = HUES["pit-lane"];
  const kit = new Kit();
  /** Which panels light, and with which of the signs: spread out, so that each is seen to come on. */
  const signs = new Map([[23, 0], [20, 1], [25, 2], [18, 3], [28, 4]]);
  let i = 0;
  for (const turn of steps(0, 345, 15)) {
    const { at, turn: face } = round(turn, 9.6);
    kit.in(at, face, () => {
      for (const x of [-0.62, 0.62]) kit.pole([x, 0, -0.12], [x, 3.1, -0.12], 0.035, { skin: 0.4 });
      for (const y of [1.05, 2.35]) {
        const sign = signs.get(i++);
        kit.box([1.62, 1.16, 0.1], [0, y, -0.06], { skin: 0.2 });
        kit.box([1.7, 0.04, 0.14], [0, y + 0.6, -0.04], { skin: 0.5 });
        for (let d = 0; d < 80; d++) {
          const [dx, dy] = [d % 8, Math.floor(d / 8)];
          const on = sign !== undefined && warns(dx, dy);
          if (!on && (light || (dx + dy) % 2)) continue;
          kit.pane(on ? 0.16 : 0.1, on ? 0.096 : 0.07, [(dx - 3.5) * 0.17, y + (dy - 4.5) * 0.104, 0.005], on ? { glow: [2.6, 2.1, 3.4], when: 0.15 + sign * 0.16 } : { glow: times(hue, 0.2) });
        }
      }
    });
  }
  // The fence they hang on, and the rail before it.
  for (const turn of steps(0, 350, 10)) {
    const [a, b] = [round(turn, 10.1).at, round(turn + 10, 10.1).at];
    kit.pole(a, [a[0], 3.9, a[2]], 0.045, { skin: 0.4 });
    for (const y of steps(0.5, 3.8, light ? 1.1 : 0.55)) kit.pole([a[0], y, a[2]], [b[0], y, b[2]], 0.01, { skin: 0.5 }, 4);
    const [c, d] = [round(turn, 8.9).at, round(turn + 10, 8.9).at];
    for (const y of [0.14, 0.34]) kit.pole([c[0], y, c[2]], [d[0], y, d[2]], 0.08, { skin: 0.45 }, 4);
  }
  return built(PLACES[3].id, kit, placeMaterial(hue, { at: [0, 6, -5], color: [6, 5, 8] }));
}

/** Tools, each a few plain shapes about its middle, `grow` metres larger all round for its outline on the board. */
const TOOLS: ((kit: Kit, z: number, grow: number, look: Parameters<Kit["box"]>[2]) => void)[] = [
  // A spanner, a hammer, a screwdriver, a ring spanner, and a T-bar.
  (k, z, g, l) => (k.box([0.075 + g, 0.62 + g, 0.02], [0, -0.05, z], l), k.ring(0.055 - g / 3, 0.13 + g / 2, [0, 0.33, z], l, 18), k.ring(0.04 - g / 4, 0.1 + g / 2, [0, -0.41, z], l, 18)),
  (k, z, g, l) => (k.box([0.06 + g, 0.72 + g, 0.02], [0, -0.1, z], l), k.box([0.36 + g, 0.13 + g, 0.02], [0.02, 0.3, z], l)),
  (k, z, g, l) => (k.box([0.035 + g, 0.5 + g, 0.02], [0, -0.16, z], l), k.box([0.12 + g, 0.34 + g, 0.02], [0, 0.23, z], l)),
  (k, z, g, l) => (k.box([0.055 + g, 0.56 + g, 0.02], [0, 0, z], l), k.ring(0.06 - g / 3, 0.115 + g / 2, [0, 0.33, z], l, 18), k.ring(0.06 - g / 3, 0.115 + g / 2, [0, -0.33, z], l, 18)),
  (k, z, g, l) => (k.box([0.055 + g, 0.74 + g, 0.02], [0, -0.03, z], l), k.box([0.46 + g, 0.06 + g, 0.02], [0, 0.34, z], l)),
];

/** Resume Analyzer: the garage, where each tool has its outline on the wall: what is there is seen, and so is what is
    missing. */
function garage(light: boolean): Built {
  const hue = HUES["pit-lane"];
  const kit = new Kit();
  const wall = (long: number) => {
    // Plates, with light in the joint at their top.
    for (const x of steps(-long / 2 + 0.95, long / 2 - 0.9, 1.9)) kit.box([1.84, 3.6, 0.06], [x, 1.8, -0.1], { skin: 0.26 });
    kit.box([long, 0.05, 0.06], [0, 3.68, -0.06], { glow: times(hue, 2.2) });
    kit.box([long, 0.14, 0.08], [0, 0.07, -0.04], { skin: 0.5 });
  };
  // The long wall, on the car's right: the board, over a bench of drawers.
  kit.in([-7.7, 0, 0], Math.PI / 2, () => {
    wall(15.2);
    kit.box([9.4, 1.25, 0.03], [0, 2.02, -0.04], { skin: 0.12 });
    const missing = new Set([3, 8]);
    steps(-4.2, 4.2, 0.84).forEach((x, i) => {
      kit.in([x, 2.02, 0], 0, () => {
        TOOLS[i % 5](kit, 0, 0.055, { glow: missing.has(i) ? [1.7, 0.5, 0.3] : times(hue, 1.3), when: 0.08 + i * 0.075 });
        if (!missing.has(i)) TOOLS[i % 5](kit, 0.035, 0, { skin: 0.95 });
        else TOOLS[i % 5](kit, 0.02, 0, { skin: 0.03 });
      });
    });
    for (const x of steps(-5.1, 5.1, 1.7)) {
      kit.box([1.62, 0.9, 0.6], [x, 0.5, 0.3], { skin: 0.3 });
      for (const y of [0.26, 0.5, 0.74]) kit.box([1.4, 0.022, 0.02], [x, y, 0.612], { skin: 0.9 });
    }
    kit.box([10.4, 0.05, 0.7], [0, 0.98, 0.32], { skin: 0.6 });
  });
  // The wall behind it: tyres, racked.
  kit.in([0, 0, -7.9], 0, () => {
    wall(15.2);
    for (const y of [0.42, 1.24, 2.06]) {
      for (const z of [0.12, 0.56]) kit.pole([-6.4, y - 0.34, z], [6.4, y - 0.34, z], 0.02, { skin: 0.6 });
      for (const x of steps(-6, 6, 0.75))
        kit.in([x, y, 0.36], 0, () => {
          kit.ring(0.19, 0.335, [0, 0, 0.18], { skin: 0.09 }, 22);
          kit.ring(0.262, 0.278, [0, 0, 0.186], { glow: times(hue, 0.85) }, 22);
          kit.ring(0.15, 0.2, [0, 0, 0.15], { skin: 0.6 }, 16);
          if (!light) kit.add(tread(), { skin: 0.07 });
        });
    }
  });
  // The frame of lamps over the car.
  for (const x of [-1.5, 1.5]) kit.box([0.09, 0.05, 6], [x, 4.62, 0], { glow: [2.6, 2.4, 3] });
  for (const z of [-3, 3]) kit.box([3.1, 0.05, 0.09], [0, 4.62, z], { glow: [2.6, 2.4, 3] });
  // Its place on the floor, painted.
  for (const x of [-1.35, 1.35]) kit.box([0.07, 0.006, 5.6], [x, 0.012, 0], { skin: 0.8 });
  for (const z of [-2.8, 2.8]) kit.box([2.77, 0.006, 0.07], [0, 0.012, z], { skin: 0.8 });
  return built(PLACES[4].id, kit, placeMaterial(hue, { at: [-1.5, 4.2, -1], color: [15, 13.6, 17] }));
}

/** StockPredict: the pit wall, where a race is guessed at from numbers. Its monitors show the recording. */
const MONITOR: [number, number] = [0.92, 0.575];
function pitWall(): Built {
  const hue = HUES["pit-lane"];
  const kit = new Kit();
  const faces: PlaneGeometry[] = [];
  for (const place of [round(14, 8.9), round(-31, 8.9), round(-76, 8.9)]) {
    kit.in(place.at, place.turn, () => {
      // The counter, on its wall; the roof over it.
      kit.box([5.6, 0.95, 0.16], [0, 0.475, 0], { skin: 0.4 });
      kit.box([5.6, 0.05, 0.62], [0, 0.98, 0.12], { skin: 0.7 });
      kit.box([5.5, 0.025, 0.02], [0, 0.9, 0.095], { glow: times(hue, 2) });
      for (const x of [-2.7, 0, 2.7]) kit.pole([x, 0.9, -0.3], [x, 3, -0.3], 0.05, { skin: 0.45 });
      kit.box([6, 0.1, 1.7], [0, 3.05, 0.1], { skin: 0.35 });
      kit.box([5.7, 0.03, 0.05], [0, 2.985, 0.75], { glow: [2.2, 2, 2.8] });
      for (const x of steps(-2.2, 2.2, 1.1)) {
        kit.pole([x, 0.1, 0.95], [x, 0.66, 0.95], 0.03, { skin: 0.6 });
        kit.add(new CylinderGeometry(0.2, 0.17, 0.03, 12).translate(x, 0.1, 0.95), { skin: 0.35 });
        kit.box([0.36, 0.06, 0.36], [x, 0.69, 0.95], { skin: 0.4 });
      }
      for (const y of [1.36, 1.98])
        for (const x of steps(-2.1, 2.1, 1.05)) {
          kit.box([MONITOR[0] + 0.06, MONITOR[1] + 0.06, 0.05], [x, y, -0.13], { skin: 0.12 });
          faces.push(new PlaneGeometry(...MONITOR).translate(x, y, -0.1).rotateY(place.turn).translate(...place.at));
        }
    });
  }
  const place = built(PLACES[5].id, kit, placeMaterial(hue, { at: [-2, 3.4, 4], color: [9, 8, 11] }));
  const monitors = new Mesh(mergeGeometries(faces), monitorMaterial(place.material));
  monitors.name = "place:monitors";
  monitors.visible = false;
  place.group.add(monitors);
  return {
    ...place,
    show(picture) {
      monitors.material.uniforms.map = picture;
      monitors.visible = true;
    },
    also: () => void (monitors.material.uniforms.uBright.value = 0.55 * place.material.uniforms.uSolid.value),
  };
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
  /** The pit wall's monitors show what the pit lane's own screen does. */
  show(picture: IUniform): void;
  /** One place, to stand on its stop's set. */
  of(id: string): { group: Group; readonly solid: number } | undefined;
  set(m: Moment): void;
};

/** How long one takes to give way to the next, in seconds: about as long as the camera's swing. */
const CHANGE = 0.4;

export function buildPlaces(light: boolean): Places {
  const made = [circuit(light), tunnel(light), street(light), warnings(light), garage(light), pitWall()].map((b, i) => ({ ...b, ...PLACES[i], solid: 0 }));
  for (const p of made) p.group.visible = false;
  return {
    all: made,
    of: (id) => made.find((p) => p.id === id),
    show: (picture) => made[5].show?.(picture),
    set({ t, time, dt, head, keep, shade }) {
      const want = placesAt(t);
      for (const p of made) {
        const to = want[p.id];
        // In the pit lane they change in time, as the camera swings; else with the scroll.
        const step = dt === undefined || p.stop !== "pit-lane" ? Infinity : dt / CHANGE;
        p.solid += Math.min(step, Math.max(-step, to - p.solid));
        p.group.visible = p.solid > 0;
        if (!p.group.visible) continue;
        const u = p.material.uniforms;
        u.uSolid.value = p.solid * shade;
        u.uTime.value = time;
        u.uCross.value = crossing(t);
        u.uHead.value = to > 0 ? head : 1;
        u.uKeep.value = keep;
        p.also?.(time);
      }
    },
  };
}
