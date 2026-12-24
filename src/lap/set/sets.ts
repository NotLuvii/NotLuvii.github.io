import { roles } from "../../content";
import { BEATS, SPANS, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";
import type { FloorLook } from "./floor";
import type { Launch } from "./launch";
import type { Lamp, RigLook, Studio } from "./rig";

/* The seven sets: how each is lit, what haze stands behind it, what its floor is, and what the car does on
   it. The car stands at the middle of every set, nose towards +z; the camera and the props are placed about
   it, in metres. Colours are linear RGB, each hue with about a fifth of its strength taken out; they are the ones a race is read by: the start lights' red,
   caution's yellow, the pit wall's blue, go's green, the fastest lap's purple, and the garage's white. */

export type SetLook = {
  /** The chapter's one colour: the trails, the car's line, the light on the way there. */
  hue: Vec3;
  haze: { deep: Vec3; haze: Vec3; glow: Vec3; from: Vec3; size: number };
  floor: FloorLook;
  rig: RigLook;
  studio: Studio;
  /** How strongly the studio shows in the paintwork. */
  shine: number;
  fog: [near: number, far: number];
  dust: { color: Vec3; amount: number; fall: number };
  /** How bright the trails burn. */
  trails: number;
  /** The words over it: light on a dark set, dark on a light one. */
  ink: "light" | "dark";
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
    its paintwork to show its shape by, and no lamp near enough to burn a spot on it. The hue is in the haze,
    the floor and the lines, and on the car only as an edge of light from behind. */
function dark(hue: Vec3, o: { haze: number; glow: number; from: Vec3; size: number; key?: Vec3; edge: Vec3; wet: number; dust?: Partial<SetLook["dust"]>; trails?: number }): SetLook {
  const [kx, , kz] = (o.key ??= [2.4, 6.2, 3]);
  const side = Math.sign(o.edge[0]) || 1;
  return {
    hue,
    haze: { deep: times(hue, 0.006), haze: times(hue, o.haze), glow: times(hue, o.glow), from: o.from, size: o.size },
    floor: { color: [0.03, 0.03, 0.033], wet: o.wet, shine: 1, fade: [6, 24] },
    rig: { key: lamp(o.key, WHITE, 52, [0, 0.4, 0]), rim: lamp(o.edge, hue, 34, [0, 0.5, 0]), fill: lamp([-1.2 * kx, 3.6, 1.6 * kz], WHITE, 9), trail: lamp([0, 0.5, -5.5], hue, 3) },
    studio: {
      wall: [0.035 + 0.03 * hue[0], 0.035 + 0.03 * hue[1], 0.035 + 0.03 * hue[2]],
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
    ink: "light",
  };
}

export const LOOKS: Record<StopId, SetLook> = {
  grid: dark(HUES.grid, { haze: 0.1, glow: 0.55, from: [0, 0.22, -1], size: 0.32, edge: [-2.5, 4.2, -6.5], wet: 0.75, trails: 1.2 }),
  "f1-simulator": dark(HUES["f1-simulator"], { haze: 0.13, glow: 0.6, from: [0.5, 0.15, -1], size: 0.4, key: [-3, 6.2, 3], edge: [5, 4, -5.5], wet: 0.6 }),
  "lap-delta": dark(HUES["lap-delta"], { haze: 0.16, glow: 0.85, from: [-0.6, 0.2, -1], size: 0.5, key: [3.4, 6, 2.4], edge: [-5.5, 4, -4.5], wet: 0.5 }),
  "vehicle-counter": dark(HUES["vehicle-counter"], { haze: 0.09, glow: 0.5, from: [-0.5, 0.1, -1], size: 0.45, key: [2.4, 6.4, 3], edge: [-4.5, 4, -5.5], wet: 0.95, dust: { fall: 3.4, amount: 0.75 } }),
  "pit-lane": dark(HUES["pit-lane"], { haze: 0.16, glow: 0.8, from: [0, 0.25, -1], size: 0.6, key: [2, 6, 2.6], edge: [-4, 4, -5.5], wet: 0.45, trails: 1 }),
  // The garage, all light: a white room without corners.
  paddock: {
    hue: HUES.paddock,
    haze: { deep: [0.62, 0.62, 0.6], haze: [0.74, 0.73, 0.7], glow: [0.3, 0.3, 0.29], from: [0.2, 0.3, -1], size: 1.1 },
    floor: { color: [0.62, 0.61, 0.59], wet: 0, shine: 0.35, fade: [4, 15] },
    rig: { key: lamp([2.4, 6, 2.6], [1, 0.98, 0.95], 46, [0, 0.4, 0]), rim: lamp([-4, 4, -4], [0.9, 0.95, 1], 50, [0, 0.5, 0]), fill: lamp([0, 4, 5], [1, 1, 1], 8), trail: lamp([0, 2.4, 0], [1, 1, 1], 4) },
    studio: { wall: [0.62, 0.62, 0.6], strips: [strip([0, 9, 0], [6, 0.2, 10], [3.4, 3.3, 3.2]), strip([10, 2, 0], [0.2, 5, 3], [0.03, 0.03, 0.03]), strip([-10, 2, 3], [0.2, 5, 3], [0.03, 0.03, 0.03])] },
    shine: 0.62,
    fog: [16, 46],
    dust: { color: [1, 1, 1], amount: 0, fall: 0 },
    trails: 0,
    ink: "dark",
  },
  // Against the light: the one set where the car is a shape, so its rain light and the start lights can speak.
  contact: {
    ...dark(HUES.contact, { haze: 0.46, glow: 2.3, from: [0.25, 0.06, 1], size: 0.55, edge: [1.6, 2.6, 7], wet: 0.7, trails: 1.6 }),
    rig: {
      key: lamp([-2.6, 4.6, -4], [1, 0.86, 0.72], 26, [0, 0.4, -1]),
      rim: lamp([1.6, 2.6, 7], [1, 0.3, 0.06], 200, [0, 0.4, 0]),
      fill: lamp([0.4, 0.6, -2.9], [1, 0.05, 0.02], 5),
      trail: lamp([-1.4, 0.7, 0.6], HUES.contact, 0.7),
    },
    studio: { wall: [0.04, 0.02, 0.012], strips: [strip([0, 8, -3], [4, 0.2, 7], [1.4, 1.2, 1]), strip([0, 1.6, 10], [18, 3.4, 0.2], times([1, 0.26, 0.05], 3.4))] },
    shine: 1,
  },
};

/** A look between two: every number `k` of the way from one to the other. The studio (what the paintwork
    reflects) and the ink can't be halfway: they change in the middle, in the gantry's shadow. */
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

/** The same for a tool's screen: there while what it does is read, the first `share` screens of its chapter, and
    up out of the way as the words turn to its limits, which are read with the car alone. */
export const beside = (into: number, share: number) => smooth(0.56, 0.94, into) * smooth(-0.14, 0.22, share - into);

/** What the car does at a point of a chapter, besides the part that comes forward (choreography.ts). `open`: 0
    whole, 1 taken apart. `drive`: metres rolled. `squat`, `scan`: see car.ts. */
export type CarPose = { at: Vec3; turn: number; open: number; drive: number; heat: number; lamp: number; squat: number; scan: [x: number, power: number] };

/** Where in the paddock the car starts to come apart, and is fully open: over the roles, so that it stands
    open when the way of working and the skills are read. */
const OPENS: [number, number] = [0.5 / (roles.length + 3), (roles.length + 1.3) / (roles.length + 3)];
/** And comes together again before it pulls away (the drive: look/passage.ts). */
const SHUTS: [number, number] = [1 - 0.87 / SPANS.paddock, 1 - 0.6 / SPANS.paddock];

/** The car stands at the middle of the stage all lap, so that one chapter can follow another round it; only
    the finish sends it off (`launch`). */
export function carAt(stop: StopId, local: number, time: number, launch?: Launch): CarPose {
  const rest: CarPose = { at: [0, 0, 0], turn: 0, open: 0, drive: 0, heat: 0, lamp: 0, squat: 0, scan: [0, 0] };
  // The bare hub, its brake still hot.
  if (stop === "lap-delta") return { ...rest, heat: smooth(0.1, 0.3, local) * (1 - smooth(0.8, 0.95, local)) };
  if (stop === "paddock") return { ...rest, open: smooth(...OPENS, local) * (1 - smooth(...SHUTS, local)) };
  if (stop === "contact") {
    // The rain light flashes as it does on track.
    return { ...rest, at: [0, 0, launch?.gone ?? 0], drive: launch?.spun ?? 0, squat: launch?.squat ?? 0, lamp: Math.sin(time * 9) > -0.2 ? 1 : 0.25 };
  }
  if (stop === "pit-lane") {
    // The scam detector's sheet of light goes over the wing and back, and rests a moment at each end.
    const sweep = Math.sin(time * 1.1);
    const here = local * BEATS["pit-lane"];
    return { ...rest, scan: [Math.sign(sweep) * Math.abs(sweep) ** 0.7 * 1.05, smooth(0.25, 0.45, here) * (1 - smooth(0.8, 0.95, here))] };
  }
  return rest;
}

/** How many start lights are lit: one after another as the lap loads, all five while the grid is read, and
    out as the lap begins. */
export function lightsLit(local: number, sinceStart: number): number {
  if (local > 0.6) return 0;
  return Math.min(5, Math.max(0, Math.floor(sinceStart / 0.45)));
}

/** How far down project `k`'s screen hangs (0: up out of the frame, 1: in place), `here` projects into the pit
    lane's `n`: one goes up as its panel goes, and then the next comes down, so only ever one is there. */
export function screenUp(k: number, here: number, n: number): number {
  const x = here - k;
  const come = k === 0 ? 1 : smooth(0.12, 0.32, x);
  const go = k === n - 1 ? 1 : 1 - smooth(0.7, 0.88, x);
  return Math.min(come, go);
}
