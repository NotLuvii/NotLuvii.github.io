export type Vec3 = readonly [number, number, number];
/** A camera keyframe: at lap progress `at`, the camera stands at `pos`, looks at `look`, with a vertical
    field of view `fov` and a `roll` about its view axis, both in degrees, and focuses `focus` metres away
    (the depth of field's sharp distance; by default the look point's). `shift` moves the picture aside to
    leave room for the words: 1 when they stand at the left, -1 at the right, 0 for none. */
export type Keyframe = { at: number; pos: Vec3; look: Vec3; fov: number; roll?: number; focus?: number; deep?: number; shift?: number };
export type Pose = { pos: Vec3; look: Vec3; fov: number; roll: number; focus: number; deep: number; shift: number; centre?: number };

type V = [number, number, number];
const sub = (a: Vec3, b: Vec3): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const mix = (a: Vec3, wa: number, b: Vec3, wb: number): V => [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
/** The point beyond an end, continuing the last segment, so the end segments have neighbours. */
const beyond = (end: Vec3, next: Vec3): V => mix(end, 2, next, -1);

/** Centripetal Catmull-Rom between p1 and p2 at s in 0…1 (Barry–Goldman). Centripetal spacing keeps the
    curve from looping or overshooting where keyframes bunch up. */
function centripetal(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, s: number): V {
  const knot = (a: Vec3, b: Vec3) => Math.max(Math.sqrt(len(sub(b, a))), 1e-4);
  const t0 = 0;
  const t1 = t0 + knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const t = t1 + s * (t2 - t1);
  const a1 = mix(p0, (t1 - t) / (t1 - t0), p1, (t - t0) / (t1 - t0));
  const a2 = mix(p1, (t2 - t) / (t2 - t1), p2, (t - t1) / (t2 - t1));
  const a3 = mix(p2, (t3 - t) / (t3 - t2), p3, (t - t2) / (t3 - t2));
  const b1 = mix(a1, (t2 - t) / (t2 - t0), a2, (t - t0) / (t2 - t0));
  const b2 = mix(a2, (t3 - t) / (t3 - t1), a3, (t - t1) / (t3 - t1));
  return mix(b1, (t2 - t) / (t2 - t1), b2, (t - t1) / (t2 - t1));
}

/** Uniform Catmull-Rom for a scalar between p1 and p2 at s in 0…1. */
const scalar = (p0: number, p1: number, p2: number, p3: number, s: number) =>
  0.5 * (2 * p1 + (p2 - p0) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s + (3 * p1 - p0 - 3 * p2 + p3) * s * s * s);

/** Further off than this, in metres, a shot is taken through a long lens. */
export const LONG = 9;

/** A camera path through keyframes, sampled by lap progress. Progress maps piecewise-linearly onto the
    keyframes' `at` values, giving a fractional keyframe index; positions and look targets follow a
    centripetal Catmull-Rom curve through the keyframes, and fov and roll a scalar one, on that index.
    Before the first keyframe and after the last, the path holds still. */
export function createPath(frames: Keyframe[]): (t: number) => Pose {
  if (frames.length < 2) throw new Error("A path needs at least two keyframes.");
  for (let i = 1; i < frames.length; i++) if (!(frames[i].at > frames[i - 1].at)) throw new Error(`Keyframe ${i} must come after keyframe ${i - 1}.`);
  const n = frames.length;
  const pos = (i: number): Vec3 => (i < 0 ? beyond(frames[0].pos, frames[1].pos) : i >= n ? beyond(frames[n - 1].pos, frames[n - 2].pos) : frames[i].pos);
  const look = (i: number): Vec3 => (i < 0 ? beyond(frames[0].look, frames[1].look) : i >= n ? beyond(frames[n - 1].look, frames[n - 2].look) : frames[i].look);
  const num = (i: number, get: (k: Keyframe) => number) =>
    i < 0 ? 2 * get(frames[0]) - get(frames[1]) : i >= n ? 2 * get(frames[n - 1]) - get(frames[n - 2]) : get(frames[i]);
  const fov = (k: Keyframe) => k.fov;
  const off = (k: Keyframe) => len(sub(k.look, k.pos));
  /** Half the height of what a shot shows, where it looks, as a power of e. */
  const shows = (k: Keyframe) => Math.log(off(k) * Math.tan((k.fov * Math.PI) / 360));
  const roll = (k: Keyframe) => k.roll ?? 0;
  const focus = (k: Keyframe) => k.focus ?? len(sub(k.look, k.pos));
  const deep = (k: Keyframe) => Math.max(focus(k), k.deep ?? 0);
  const shift = (k: Keyframe) => k.shift ?? 0;
  const hold = (k: Keyframe): Pose => ({ pos: k.pos, look: k.look, fov: k.fov, roll: roll(k), focus: focus(k), deep: deep(k), shift: shift(k) });

  return (t: number): Pose => {
    if (!(t > frames[0].at)) return hold(frames[0]);
    if (t >= frames[n - 1].at) return hold(frames[n - 1]);
    let i = 0;
    while (frames[i + 1].at <= t) i++;
    const s = (t - frames[i].at) / (frames[i + 1].at - frames[i].at);
    const at = centripetal(pos(i - 1), pos(i), pos(i + 1), pos(i + 2), s);
    const to = centripetal(look(i - 1), look(i), look(i + 1), look(i + 2), s);
    const along = (get: (k: Keyframe) => number) => scalar(num(i - 1, get), num(i, get), num(i + 1, get), num(i + 2, get), s);
    // To a place far off and back, the lens closes as the camera goes, so that what it looks at doesn't shrink and grow again.
    const long = Math.max(off(frames[i]), off(frames[i + 1])) > LONG;
    return {
      pos: at,
      look: to,
      fov: long ? (Math.atan(Math.exp(along(shows)) / len(sub(to, at))) * 360) / Math.PI : along(fov),
      roll: scalar(num(i - 1, roll), num(i, roll), num(i + 1, roll), num(i + 2, roll), s),
      focus: scalar(num(i - 1, focus), num(i, focus), num(i + 1, focus), num(i + 2, focus), s),
      deep: scalar(num(i - 1, deep), num(i, deep), num(i + 1, deep), num(i + 2, deep), s),
      shift: Math.min(1, Math.max(-1, scalar(num(i - 1, shift), num(i, shift), num(i + 1, shift), num(i + 2, shift), s))),
    };
  };
}
