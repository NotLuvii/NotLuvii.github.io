import { pit, roles } from "../../content";
import { BEATS, panelFrom, SPANS, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";
import type { Beam, SmokeLook } from "../look/smoke";
import type { Air } from "./dust";
import type { FloorLook } from "./floor";
import type { FlowLook } from "./flow";
import type { Launch } from "./launch";
import type { Bends } from "./racing-line";
import type { Lamp, RigLook, Studio } from "./rig";

/* The seven sets: how each is lit, what its floor is, and what the car does on it. Behind them is black, but for the
   paddock's white: a set's colour is only in the light along the car's lines, and on the edges of its body. The car stands at the middle of every set, nose towards +z; the camera and the props are placed about
   it, in metres. Colours are linear RGB, each hue with about a fifth of its strength taken out; they are the ones a race is read by: the start lights' red,
   caution's yellow, the pit wall's blue, go's green, the fastest lap's purple, and white. */

export type SetLook = {
  /** The chapter's one colour: the light along the car's lines, the line painted on it, the light on the way there. */
  hue: Vec3;
  floor: FloorLook;
  rig: RigLook;
  studio: Studio;
  /** How strongly the studio shows in the paintwork. */
  shine: number;
  fog: [near: number, far: number];
  /** What is in its air (dust.ts). */
  dust: Air;
  /** The smoke its light is seen in (look/smoke.ts). */
  smoke: SmokeLook;
  /** How bright each line of light along the car burns. */
  flow: FlowLook;
  /** How far behind the car they are seen, in metres. */
  tail: number;
  /** The racing line: how far round it comes, behind the car and ahead of it, and how bright it is (racing-line.ts). */
  bends: Bends;
  line: number;
  /** Whether it stands in the white room, 0 or 1. */
  white: number;
};

const lamp = (at: Vec3, color: Vec3, power: number, to?: Vec3): Lamp => (to ? { at, color, power, to } : { at, color, power });
const strip = (at: Vec3, size: Vec3, color: Vec3) => ({ at, size, color });
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const times = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

/** The pit lane's projects have a colour each, unlike their neighbours': a warning's pink, a page's white, and the
    fastest lap's purple for the one that guesses at what comes next. */
export const PIT_HUES: Vec3[] = [
  [0.8, 0.055, 0.27],
  [0.46, 0.57, 0.66],
  [0.46, 0.07, 0.72],
];

export const HUES: Record<StopId, Vec3> = {
  grid: [0.78, 0.06, 0.035],
  "f1-simulator": [0.8, 0.42, 0.06],
  "lap-delta": [0.07, 0.2, 0.7],
  "vehicle-counter": [0.06, 0.56, 0.24],
  "pit-lane": PIT_HUES[0],
  paddock: [0.9, 0.9, 0.86],
  contact: [0.82, 0.16, 0.05],
};

const WHITE: Vec3 = [1, 0.95, 0.88];

/** A beam of the section's colour: from where, to where, how strong, how wide, and how white its middle is, 0–1. */
type Shaft = [at: Vec3, to: Vec3, power: number, wide: number, white?: number];
const beamsOf = (hue: Vec3, shafts: Shaft[]): Beam[] =>
  shafts.map(([at, to, power, wide, white = 0]) => ({ at, to, power, wide, color: hue.map((c, i) => c + (0.6 * WHITE[i] - c) * white) as unknown as Vec3 }));

/** A set in the dark, with the car lit as a car is in a studio: long thin strips over it and beside it, that run its
    way, so that their reflections draw its lines from nose to tail; little light on its flat sides, which go
    dark; and the set's own colour from behind on both edges, so that it stands in the same light as the lines
    round it. The floor is black, and wet: it shows what stands on it, and the pool of light the car stands in. `wet`: how
    much of it is under water, from 0; past 1 it is all one sheet. */
function dark(hue: Vec3, o: { key?: Vec3; edge: Vec3; wet: number; ground?: number; flow: FlowLook; tail?: number; bends: Bends; dust?: Partial<SetLook["dust"]>; smoke: { amount?: number; wind?: Vec3; beams: Shaft[] } }): SetLook {
  const [kx, , kz] = (o.key ??= [2.4, 6.2, 3]);
  const side = Math.sign(o.edge[0]) || 1;
  const ground = o.ground ?? 0.024;
  return {
    hue,
    floor: { color: [ground, ground, ground + 0.0005], wet: o.wet, shine: 2, fade: [6, 24] },
    rig: { key: lamp([0.5 * kx, 6.6, 0.4 * kz], WHITE, 11, [0, 0.4, 0]), rim: lamp(o.edge, hue, 56, [0, 0.5, 0]), fill: lamp([-0.8 * o.edge[0], 1.7, 0.9 * o.edge[2]], hue, 9), trail: lamp([0, 0.4, -3.4], hue, 3) },
    studio: {
      wall: [0.006, 0.006, 0.0065],
      strips: [
        // Over it: two lines of light, one along each shoulder.
        strip([1.7, 6, 0], [0.36, 0.05, 15], times(WHITE, 14)),
        strip([-1.7, 6, 0], [0.36, 0.05, 15], times(WHITE, 14)),
        // Beside it: one low along the flank in white, and the set's colour along the other.
        strip([-side * 9, 2.3, 1], [0.05, 0.3, 16], times(WHITE, 7.5)),
        strip([side * 9, 1.7, -1], [0.05, 0.75, 16], times(hue, 13)),
        // And the colour behind, for the edges that face away.
        strip([0, 1.9, -10], [13, 0.7, 0.05], times(hue, 11)),
      ],
    },
    shine: 1,
    fog: [7, 30],
    dust: { color: times(hue, 2.6), amount: 0.9, fall: 0.05, wind: 0.7, sway: 0.25, flicker: 0, ...o.dust },
    smoke: { amount: o.smoke.amount ?? 1, wind: o.smoke.wind ?? [0.05, 0.02, 0.5], beams: beamsOf(hue, o.smoke.beams) },
    flow: o.flow,
    tail: o.tail ?? 4.6,
    bends: o.bends,
    line: 1,
    white: 0,
  };
}

/** The pit lane's projects, each lit in its own way as well: the first hard from the side it is looked at, over a wet road;
    the second from over it, evenly, as a page is on a light table, over a floor like a mirror; the last from behind, so that it is mostly edges. */
export const PIT_LOOKS: SetLook[] = [
  dark(PIT_HUES[0], { key: [3, 6, 4], edge: [-4, 4, -5.5], wet: 0.95, flow: [1, 1, 1, 0.8], bends: [9, 7], dust: { amount: 1.5, fall: 0.03, wind: 0.15, sway: 1.1, flicker: 0.5 }, smoke: { wind: [0.12, 0.03, 0.15], beams: [[[-5, 9, 5], [0.5, 0, 1], 1.1, 0.16, 0.2], [[6, 9, 1], [0, 0, 1], 0.8, 0.14], [[-2, 9, -7], [0, 0, -1.5], 1, 0.2]] } }),
  dark(PIT_HUES[1], { key: [1, 7, 0.5], edge: [4.5, 5, -3], wet: 1.6, ground: 0.006, flow: [0.7, 0.8, 0.8, 0.6], bends: [9, 7], dust: { amount: 0.8, fall: 0.35, wind: 0.05, sway: 0.1 }, smoke: { amount: 2.8, wind: [0.04, -0.12, 0.05], beams: [[[0, 10, 2], [0, 0, 2], 1, 0.12, 0.4], [[0, 10, -2.5], [0, 0, -2.5], 1, 0.12, 0.4], [[0, 10, -7], [0, 0, -7], 0.9, 0.12]] } }),
  dark(PIT_HUES[2], { key: [-2, 5, -4], edge: [3.4, 3.2, 6], wet: 0.7, flow: [1, 1, 1, 1], bends: [-8, 7], dust: { amount: 1.2, fall: 0, wind: 3.4, sway: 0.7, flicker: 0.3 }, smoke: { amount: 1.5, wind: [0, 0, 1.6], beams: [[[4, 7, 8], [0, 0, -2], 1, 0.13], [[-5, 7, 8], [0, 0, -2], 1, 0.13], [[0, 9, -6], [0, 0, -3], 0.8, 0.2, 0.2]] } }),
];
/** The pit lane's look `k` projects in: between two while the camera swings from one to the next. */
export function laneLook(k: number): SetLook {
  const at = Math.min(pit.length - 1, Math.max(0, k));
  const from = Math.min(pit.length - 2, Math.floor(at));
  return at === from ? PIT_LOOKS[from] : at === from + 1 ? PIT_LOOKS[from + 1] : mixLook(PIT_LOOKS[from], PIT_LOOKS[from + 1], at - from);
}

export const LOOKS: Record<StopId, SetLook> = {
  // Its tail points at the words here, and at the finish: the lines stop short of them.
  grid: dark(HUES.grid, { edge: [-2.5, 4.2, -6.5], wet: 0.75, flow: [0.9, 1, 1, 0.8], tail: 1.9, bends: [-9, 7], dust: { amount: 1.5, fall: -0.24, wind: 0.35, sway: 0.6, flicker: 0.8 }, smoke: { amount: 0.95, wind: [0.1, 0.05, 0.3], beams: [[[-4.5, 9, -6], [0, 0, 0], 1.1, 0.16], [[4, 9, -5], [0.6, 0, 1.5], 0.9, 0.14], [[-1, 10, 10], [0, 0, 5], 0.8, 0.3]] } }),
  "f1-simulator": dark(HUES["f1-simulator"], { key: [-3, 6.2, 3], edge: [5, 4, -5.5], wet: 0.6, flow: [1, 0.7, 0.8, 1], bends: [-8, -9], dust: { fall: 0.12, wind: 2.2, sway: 0.25, flicker: 0.45 }, smoke: { amount: 1.4, wind: [0.05, 0.02, 1.1], beams: [[[8, 6.5, -7], [0, 0.4, 0], 1.5, 0.12, 0.25], [[8, 7.5, -3], [0, 0, 2.5], 1.2, 0.1, 0.15], [[-6, 9, -6], [-1, 0, -2], 0.8, 0.2]] } }),
  "lap-delta": dark(HUES["lap-delta"], { key: [3.4, 6, 2.4], edge: [-5.5, 4, -4.5], wet: 0.5, flow: [0.8, 1, 1, 0.6], bends: [10, -7], dust: { amount: 0.7, fall: 0, wind: 7, sway: 0.06 }, smoke: { amount: 2.8, wind: [0, 0, 2.6], beams: [[[-4.5, 10, -4], [-3, 0, -4], 1.2, 0.11, 0.15], [[4.5, 10, -4], [3, 0, -4], 1.2, 0.11, 0.15], [[0, 10, 5], [0, 0, 3], 1, 0.16]] } }),
  "vehicle-counter": dark(HUES["vehicle-counter"], { key: [2.4, 6.4, 3], edge: [-4.5, 4, -5.5], wet: 0.95, flow: [0.8, 0.9, 0.9, 1], bends: [-9, 8], dust: { fall: 4.6, wind: 0.9, sway: 0.02, amount: 1.15 }, smoke: { amount: 0.55, wind: [0.08, -0.3, 0.3], beams: [[[0, 10, -0.5], [0, 0, 0], 1.3, 0.12, 0.1], [[-7, 8, -8], [-5, 0, -7], 0.8, 0.1], [[7, 8, -8], [5, 0, -7], 0.8, 0.1]] } }),
  // Its first project's, which the car comes down to; the others' follow (laneLook).
  "pit-lane": PIT_LOOKS[0],
  // The one white set. Nothing round the car at all: it floats, in light from everywhere, with two dark panels for its
  // paintwork to show its shape by.
  paddock: {
    hue: HUES.paddock,
    floor: { color: [0.62, 0.61, 0.59], wet: 0, shine: 0.35, fade: [4, 15] },
    rig: { key: lamp([2.4, 6, 2.6], [1, 0.98, 0.95], 46, [0, 0.4, 0]), rim: lamp([-4, 4, -4], [0.9, 0.95, 1], 50, [0, 0.5, 0]), fill: lamp([0, 4, 5], [1, 1, 1], 8), trail: lamp([0, 2.4, 0], [1, 1, 1], 4) },
    studio: { wall: [0.62, 0.62, 0.6], strips: [strip([0, 9, 0], [6, 0.2, 10], [3.4, 3.3, 3.2]), strip([10, 2, 0], [0.2, 5, 3], [0.03, 0.03, 0.03]), strip([-10, 2, 3], [0.2, 5, 3], [0.03, 0.03, 0.03])] },
    shine: 0.7,
    fog: [16, 46],
    dust: { color: [1, 1, 1], amount: 0, fall: 0, wind: 0, sway: 0.3, flicker: 0 },
    // Its lamps stand where the grid's do, unlit: a look between the two has them all.
    smoke: { amount: 0, wind: [0, 0, 0.2], beams: beamsOf([0, 0, 0], [[[-4.5, 9, -6], [0, 0, 0], 0, 0.16], [[4, 9, -5], [0, 0, 1], 0, 0.14], [[0, 9, 6], [0, 0, 2], 0, 0.16]]) },
    flow: [0, 0, 0, 0],
    tail: 2,
    bends: [6, -5],
    line: 1,
    white: 1,
  },
  // The start lights ahead of the car are its light: the fill grows with every column of them (world.ts).
  contact: {
    ...dark(HUES.contact, { edge: [4.5, 3.4, 5.5], wet: 0.7, flow: [0.8, 1, 1, 0.9], tail: 1.9, bends: [-9, 0], dust: { amount: 1.2, fall: -0.16, wind: 0.9, sway: 0.5, flicker: 0.9 }, smoke: { amount: 1.1, wind: [0.06, 0.05, 0.7], beams: [[[-5, 8, 7], [0, 0, 0], 1.1, 0.14], [[5, 8, 7], [0, 0, 0], 1.1, 0.14], [[0, 9, -7], [0, 0, -2], 0.9, 0.2, 0.1]] } }),
    rig: {
      key: lamp([-3, 6, -3.4], WHITE, 14, [0, 0.4, -0.4]),
      rim: lamp([4.5, 3.4, 5.5], HUES.contact, 60, [0, 0.4, 0]),
      fill: lamp([0, 2.3, 4.4], [1, 0.07, 0.03], 26),
      trail: lamp([0, 0.6, -3.2], [1, 0.05, 0.02], 1.2),
    },
  },
};

/** A look between two: every number `k` of the way from one to the other. The studio (what the paintwork
    reflects) can't be halfway: it changes in the middle, in the dark. */
export function mixLook(a: SetLook, b: SetLook, k: number): SetLook {
  const mix = <T>(x: T, y: T): T => {
    if (typeof x === "number") return (x + ((y as number) - x) * k) as T;
    if (Array.isArray(x)) return x.map((v, i) => mix(v, (y as unknown[])[i])) as T;
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([key, v]) => [key, key in (y as object) ? mix(v, (y as Record<string, unknown>)[key]) : v])) as T;
    return (k < 0.5 ? x : y) as T;
  };
  const { studio: sa, ...restA } = a;
  const { studio: sb, ...restB } = b;
  return { ...mix(restA, restB), studio: k < 0.5 ? sa : sb } as SetLook;
}

/** How far down what hangs over the road is, 0–1, `into` screens past the chapter's start and `left` before its
    end: the car comes in under it, and leaves. */
export const lowered = (into: number, left: number) => smooth(0.56, 0.94, into) * smooth(0.5, 0.86, left);
/** The same for a tool's screen: it comes down as the camera swings to the tool's part, `share` screens in, and is
    out of the way while the whole car is shown. */
export const beside = (into: number, left: number, share: number) => smooth(share - 0.32, share + 0.05, into) * smooth(0.5, 0.86, left);

/** How much of what is drawn on a part is there: from the camera's swing to it, `from` screens in, until it leaves. */
export const during = (into: number, from: number, left: number) => smooth(from - 0.06, from + 0.06, into) * smooth(0.62, 0.8, left);

/** What the car does at a point of a chapter. `open`: 0
    whole, 1 taken apart. `drive`: metres rolled. `squat`, `scan`: see car.ts. */
export type CarPose = { at: Vec3; turn: number; open: number; drive: number; lamp: number; squat: number; scan: [x: number, power: number] };

/** Where in the paddock the car starts to come apart, and is fully open: over the roles, so that it stands
    open when the way of working and the skills are read. */
const OPENS: [number, number] = [0.5 / BEATS.paddock, (roles.length + 0.9) / BEATS.paddock];
/** And comes together again before it pulls away (the drive: look/passage.ts). */
const SHUTS: [number, number] = [1 - 0.87 / SPANS.paddock, 1 - 0.6 / SPANS.paddock];

/** The car stands at the middle of the stage all lap, so that one chapter can follow another round it; only
    the finish sends it off (`launch`). */
export function carAt(stop: StopId, local: number, time: number, launch?: Launch): CarPose {
  const rest: CarPose = { at: [0, 0, 0], turn: 0, open: 0, drive: 0, lamp: 0, squat: 0, scan: [0, 0] };
  if (stop === "paddock") return { ...rest, open: smooth(...OPENS, local) * (1 - smooth(...SHUTS, local)) };
  if (stop === "contact") {
    // The rain light flashes as it does on track.
    return { ...rest, at: [0, 0, launch?.gone ?? 0], drive: launch?.spun ?? 0, squat: launch?.squat ?? 0, lamp: Math.sin(time * 9) > -0.2 ? 1 : 0.25 };
  }
  if (stop === "pit-lane") {
    // The scam detector's sheet of light goes over the wing and back, and rests a moment at each end.
    const sweep = Math.sin(time * 1.1);
    const into = local * SPANS["pit-lane"];
    return { ...rest, scan: [Math.sign(sweep) * Math.abs(sweep) ** 0.7 * 1.05, during(into, panelFrom(stop, 1), panelFrom(stop, 2) - into + 0.7)] };
  }
  return rest;
}

/** How many start lights are lit: one after another as the lap loads, all five while the grid is read, and
    out as the lap begins. */
export function lightsLit(local: number, sinceStart: number): number {
  if (local > 0.6) return 0;
  return Math.min(5, Math.max(0, Math.floor(sinceStart / 0.45)));
}
