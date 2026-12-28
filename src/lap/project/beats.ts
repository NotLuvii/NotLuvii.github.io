import { chapters, details, lap, pit } from "../../content";
import { globalT, panelFrom, SPANS, type StopId } from "../chapters";
import type { Pose, Vec3 } from "../keyframes";
import type { Side } from "../pages";
import { PATH } from "../path";
import { pitRead, READING, type ToolStop } from "../screens";
import { blend } from "../swings";

/* A project's own page: what it says, in what order and for how long, and where the camera is meanwhile. It is the
   lap's own car, in the project's own light: the page opens on the shot its project is named over on the lap, goes to
   the part of the car that does the same, plays the recording over it all, walks round the car a step at a time, and
   ends on the shot the next project opens with. */

export type PartKey = keyof typeof lap.page.parts;
export type Beat = {
  /** What it shows (render.ts). */
  kind: "name" | "what" | "about" | "run" | "step" | "found" | "checked" | "limits" | "try" | "built" | "next";
  /** Which of its kind. */
  nth: number;
  /** Where in the strip along the foot it counts. */
  part: PartKey;
  /** In screens of scroll; 0: as tall as what is in it, which scrolls by. */
  length: number;
  side: Side;
};

type Project = { id: string; stop: ToolStop & StopId; /** Its place in the pit lane. */ k: number; hue: string; name: string; kind: string };
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(", ");
/** Every project with a page, in lap order. `hue`: its colour (lap.css). */
export const PROJECTS: Project[] = [
  ...chapters.map((c, i) => ({ id: c.id, stop: c.id as ToolStop & StopId, k: -1, hue: ["#dfb24c", "#88a6e6", "#74d6a2"][i], name: c.name, kind: join(c.kind, c.year) })),
  ...pit.map((p, k) => ({ id: p.id, stop: "pit-lane" as const, k, hue: ["#ee8ca6", "#cddae6", "#b99ce4"][k], name: p.title, kind: join(p.kind, p.year, p.note) })),
];
export const indexOf = (id: string) => PROJECTS.findIndex((p) => p.id === id);
export const nextOf = (id: string) => PROJECTS[(indexOf(id) + 1) % PROJECTS.length];

const made = new Map<string, Beat[]>();
/** What a project's page shows, in order. */
export function beatsOf(id: string): Beat[] {
  if (made.has(id)) return made.get(id)!;
  const { k } = PROJECTS[indexOf(id)];
  const beat = (kind: Beat["kind"], part: PartKey, length: number, side: Side, n = 1): Beat[] => Array.from({ length: n }, (_, nth) => ({ kind, nth, part, length, side }));
  const beats = [
    ...beat("name", "name", 1.3, "foot"),
    ...beat("what", "what", 1.2, "beside"),
    ...beat("about", "what", 1.2, "beside"),
    ...(k < 0 ? beat("run", "run", 1.3, "whole", 3) : beat("run", "run", 2.2, "whole")),
    ...beat("step", "steps", 1.15, "left", details[id].steps.length),
    ...beat("found", "found", 1.7, "left"),
    ...(details[id].checked ? beat("checked", "limits", 1.15, "left") : []),
    ...beat("limits", "limits", 1.2, "beside"),
    ...(pit[k]?.tryIt ? beat("try", "try", 0, "whole") : []),
    ...beat("built", "next", 1.15, "left"),
    ...beat("next", "next", 1.9, "foot"),
  ];
  made.set(id, beats);
  return beats;
}
const first = (id: string, kind: Beat["kind"]) => beatsOf(id).findIndex((b) => b.kind === kind);
/** Where the recording begins and ends, in beats. */
export const runOf = (id: string): [number, number] => [first(id, "run"), first(id, "step")];
/** Behind the recording, once it covers everything, the car goes back to stand whole for the steps. */
export const cutAt = (id: string) => runOf(id)[0] + 0.6;

const stopOf = (stop: StopId) => lap.stops.findIndex((s) => s.id === stop);
/** Lap progress so many screens into a stop. */
const into = (stop: StopId, screens: number) => globalT(stopOf(stop), screens / SPANS[stop]);
const lerp = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k));

/** The stretch of the lap a project is named in, before its screen comes down (`beside`, set/sets.ts), and the one its part of the car is shown in, up to where its recording
    has begun to play. */
function stretches({ stop, k }: Project): { name: [number, number]; does: [number, number] } {
  const [from, to] = k < 0 ? READING[stop as Exclude<ToolStop, "pit-lane">] : pitRead(k);
  const read = (share: number) => globalT(stopOf(stop), from + share * (to - from));
  if (k < 0) return { name: [into(stop, 0.96), into(stop, 1.06)], does: [read(0), read(0.04)] };
  const start = panelFrom("pit-lane", 2 * k);
  return { name: [into(stop, start + (k === 0 ? 0.75 : 0.12)), into(stop, panelFrom("pit-lane", 2 * k + 1) - 0.34)], does: [read(0), read(0.04)] };
}

const round = (turn: number, far: number, high: number): Vec3 => [far * Math.sin((turn * Math.PI) / 180), high, far * Math.cos((turn * Math.PI) / 180)];
const shot = (pos: Vec3, look: Vec3, fov: number, shift: number, focus?: number, deep?: number): Pose => {
  const f = focus ?? Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2]);
  return { pos, look, fov, roll: 0, focus: f, deep: Math.max(f, deep ?? 0), shift };
};
/** The walk round the car, a stop for each step: how far on, how far off, how high, and what of the car it is about. */
const WALK: [turn: number, far: number, high: number, look: Vec3][] = [
  [0, 6.8, 1.0, [0, 0.45, 0]],
  [58, 5.2, 0.62, [0, 0.45, 0.2]],
  [118, 7.0, 2.6, [0, 0.35, 0]],
  [176, 6.2, 0.9, [0, 0.45, -0.1]],
];
/** Where it starts from, for each project, and which way round it goes: no two alike. */
const FROM: [turn: number, way: 1 | -1][] = [
  [-60, 1],
  [70, -1],
  [-150, -1],
  [40, 1],
  [130, 1],
  [-25, -1],
];

type Held = [from: Pose, to: Pose];
const held = new Map<string, Held[]>();
/** Each beat's shot, from where it is first seen to where it is left: the camera is never quite still. */
function shots(id: string): Held[] {
  if (held.has(id)) return held.get(id)!;
  const i = indexOf(id);
  const p = PROJECTS[i];
  const { name, does } = stretches(p);
  const [turn, way] = FROM[i];
  const at = (on: number, far: number, high: number, look: Vec3, shift = 1.2): Held => [shot(round(turn + way * on, far, high), look, 40, shift), shot(round(turn + way * (on + 9), far, high), look, 40, shift)];
  // The part again, from its other side.
  const part = PATH(does[0]);
  const other: Held = p.k < 0 ? [PATH(into(p.stop, 2.85)), PATH(into(p.stop, 3.3))] : [{ ...part, pos: [-part.pos[0], part.pos[1] + 0.25, part.pos[2]] }, { ...part, pos: [-part.pos[0] * 1.1, part.pos[1] + 0.3, part.pos[2]] }];
  const opens = PATH(stretches(nextOf(id)).name[0]);
  const all = beatsOf(id).map((b): Held => {
    switch (b.kind) {
      case "name":
        return [PATH(name[0]), PATH(name[1])];
      case "what":
      case "about":
      case "run":
        return [PATH(does[0]), PATH(does[1])];
      case "step": {
        const [on, far, high, look] = WALK[b.nth];
        return at(on, far, high, look);
      }
      case "found":
        return at(232, 6.4, 1.5, [0, 0.4, 0], 1.5);
      case "checked":
        return at(286, 5, 0.9, [0, 0.45, 0]);
      case "limits":
        return other;
      case "try":
      case "built":
        return at(330, 6.2, 3.1, [0, 0.3, 0]);
      case "next":
        return [opens, opens];
    }
  });
  held.set(id, all);
  return all;
}

/** How long before a line between two beats the camera sets off, and after it arrives, in beats. */
const HALF = 0.36;
const ease = (k: number) => k * k * (3 - 2 * k);

/** The camera `u` beats into a project's page. */
export function viewOf(id: string, u: number): Pose {
  const all = shots(id);
  const n = all.length;
  const x = Math.min(n - 1e-6, Math.max(0, u));
  const cut = cutAt(id);
  const [run, steps] = runOf(id);
  // Behind the recording it is already where the first step will be.
  const which = (i: number) => (i >= run && i < steps && x >= cut ? steps : i);
  const at = (i: number) => {
    const [a, b] = all[which(i)];
    return which(i) === i ? blend(a, b, ease(Math.min(1, Math.max(0, x - i)))) : a;
  };
  const line = Math.round(x);
  const k = (x - line + HALF) / (2 * HALF);
  if (line <= 0 || line >= n || k <= 0 || k >= 1 || which(line - 1) === which(line)) return at(Math.floor(x));
  return blend(at(line - 1), at(line), k);
}

/** Where on the lap the car and its light are, `u` beats into a project's page: at its own project's place, whole or
    with its part and its recording, and at the end at the next one's. */
export function worldOf(id: string, u: number): { t: number; project: string } {
  const n = beatsOf(id).length;
  const p = PROJECTS[indexOf(id)];
  if (u >= n - 1) {
    const next = nextOf(id);
    return { t: stretches(next).name[0], project: next.id };
  }
  const { name, does } = stretches(p);
  if (u >= cutAt(id)) return { t: name[1], project: id };
  const t = u < 1 - HALF ? lerp(name[0], name[1], u / (1 - HALF)) : u < 1 + HALF ? lerp(name[1], does[0], (u - 1 + HALF) / (2 * HALF)) : lerp(does[0], does[1], (u - 1 - HALF) / (runOf(id)[0] - 1 - HALF));
  return { t, project: id };
}

/** The stop a project stands in, for its colour. */
export const placeOf = (id: string) => PROJECTS[indexOf(id)].stop;
