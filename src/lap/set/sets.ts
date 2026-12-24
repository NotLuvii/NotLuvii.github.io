import { roles } from "../../content";
import { PANEL, SPANS, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";
import type { FloorLook } from "./floor";
import type { Launch } from "./launch";
import type { Lamp, RigLook, Studio } from "./rig";

/* The seven sets: how each is lit, what its floor is, and what the car does on it. Behind all of them is black:
   a set's colour is only in its lines of light, the car's own line and the edge of light on it. The car stands at the middle of every set, nose towards +z; the camera and the props are placed about
   it, in metres. Colours are linear RGB, each hue with about a fifth of its strength taken out; they are the ones a race is read by: the start lights' red,
   caution's yellow, the pit wall's blue, go's green, the fastest lap's purple, and white. */

export type SetLook = {
  /** The chapter's one colour: the trails, the car's line, the light on the way there. */
  hue: Vec3;
  floor: FloorLook;
  rig: RigLook;
  studio: Studio;
  /** How strongly the studio shows in the paintwork. */
  shine: number;
  fog: [near: number, far: number];
  dust: { color: Vec3; amount: number; fall: number };
  /** How bright the trails burn. */
  trails: number;
};

const lamp = (at: Vec3, color: Vec3, power: number, to?: Vec3): Lamp => (to ? { at, color, power, to } : { at, color, power });
const strip = (at: Vec3, size: Vec3, color: Vec3) => ({ at, size, color });
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const times = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

export const HUES: Record<StopId, Vec3> = {
  grid: [0.78, 0.06, 0.035],
  "f1-simulator": [0.8, 0.42, 0.06],
  "lap-delta": [0.07, 0.2, 0.7],
  "vehicle-counter": [0.06, 0.56, 0.24],
  "pit-lane": [0.34, 0.1, 0.72],
  paddock: [0.9, 0.9, 0.86],
  contact: [0.82, 0.16, 0.05],
};

const WHITE: Vec3 = [1, 0.95, 0.88];

/** A dark set of one hue, with the car lit as the garage lights it: a soft white key from above, white strips for
    its paintwork to show its shape by, and no lamp near enough to burn a spot on it. The floor is black glass: what
    is seen in it is only what stands on it. */
function dark(hue: Vec3, o: { key?: Vec3; edge: Vec3; wet: number; dust?: Partial<SetLook["dust"]>; trails?: number }): SetLook {
  const [kx, , kz] = (o.key ??= [2.4, 6.2, 3]);
  const side = Math.sign(o.edge[0]) || 1;
  return {
    hue,
    floor: { color: [0.0035, 0.0035, 0.0038], wet: o.wet, shine: 1, fade: [6, 24] },
    rig: { key: lamp(o.key, WHITE, 52, [0, 0.4, 0]), rim: lamp(o.edge, hue, 34, [0, 0.5, 0]), fill: lamp([-1.2 * kx, 3.6, 1.6 * kz], WHITE, 9), trail: lamp([0, 0.5, -5.5], hue, 3) },
    studio: {
      wall: [0.02, 0.02, 0.021],
      strips: [
        strip([0, 9, 0], [5, 0.2, 10], [2.5, 2.42, 2.3]),
        strip([-side * 10, 3.4, 2], [0.2, 3, 8], [0.95, 0.92, 0.88]),
        strip([side * 10, 2.4, -2], [0.2, 1.6, 10], times(hue, 1.7)),
        strip([0, 2.2, -10], [12, 1.4, 0.2], times(hue, 1.7)),
      ],
    },
    shine: 0.9,
    fog: [7, 30],
    dust: { color: times(hue, 1.6), amount: 0.5, fall: 0.05, ...o.dust },
    trails: o.trails ?? 0.8,
  };
}

export const LOOKS: Record<StopId, SetLook> = {
  grid: dark(HUES.grid, { edge: [-2.5, 4.2, -6.5], wet: 0.75, trails: 1.2 }),
  "f1-simulator": dark(HUES["f1-simulator"], { key: [-3, 6.2, 3], edge: [5, 4, -5.5], wet: 0.6 }),
  "lap-delta": dark(HUES["lap-delta"], { key: [3.4, 6, 2.4], edge: [-5.5, 4, -4.5], wet: 0.5 }),
  "vehicle-counter": dark(HUES["vehicle-counter"], { key: [2.4, 6.4, 3], edge: [-4.5, 4, -5.5], wet: 0.95, dust: { fall: 3.4, amount: 0.75 } }),
  "pit-lane": dark(HUES["pit-lane"], { key: [2, 6, 2.6], edge: [-4, 4, -5.5], wet: 0.45, trails: 1 }),
  // Nothing round the car at all: it floats, lit white, with an edge of light on both its sides.
  paddock: {
    ...dark(HUES.paddock, { edge: [-4.5, 3.6, -5], wet: 0, dust: { amount: 0.35 }, trails: 0 }),
    studio: { wall: [0.03, 0.03, 0.031], strips: [strip([0, 9, 0], [6, 0.2, 10], [3, 2.9, 2.8]), strip([10, 2, 0], [0.2, 4, 7], [1.5, 1.48, 1.44]), strip([-10, 2, 1], [0.2, 4, 7], [1.5, 1.48, 1.44]), strip([0, 2.4, -10], [9, 1.2, 0.2], [1.6, 1.6, 1.56])] },
  },
  // The start lights ahead of the car are its light: the fill grows with every column of them (world.ts).
  contact: {
    ...dark(HUES.contact, { edge: [4.5, 3.4, 5.5], wet: 0.7, trails: 1.6 }),
    rig: {
      key: lamp([-3, 6, -3.4], WHITE, 34, [0, 0.4, -0.4]),
      rim: lamp([4.5, 3.4, 5.5], HUES.contact, 34, [0, 0.4, 0]),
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
const OPENS: [number, number] = [0.5 / (roles.length + 3), (roles.length + 1.3) / (roles.length + 3)];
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
    return { ...rest, scan: [Math.sign(sweep) * Math.abs(sweep) ** 0.7 * 1.05, during(into, PANEL, 2 * PANEL - into + 0.7)] };
  }
  return rest;
}

/** How many start lights are lit: one after another as the lap loads, all five while the grid is read, and
    out as the lap begins. */
export function lightsLit(local: number, sinceStart: number): number {
  if (local > 0.6) return 0;
  return Math.min(5, Math.max(0, Math.floor(sinceStart / 0.45)));
}
