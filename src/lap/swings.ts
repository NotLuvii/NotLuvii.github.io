import { chapterStart, TOTAL_SPAN } from "./chapters";
import { LONG, type Pose, type Vec3 } from "./keyframes";
import { LINES, PATH, zoneAt } from "./path";

/* In the sectors the car stays where it landed, and the camera moves in quick swings: as the scroll passes a line
   (path.ts) the camera goes round the car to its next shot in its own time, under half a second, however slowly
   or fast the page is scrolled. Between two swings it follows the scroll, as it does in the rest of the lap. */

/** How long a swing takes, in seconds. */
export const SWING = 0.46;
/** How far from its sector's own lines the lap must be for a swing, in screens: the car has landed, or the camera
    has come out of it. */
const SETTLED = 0.5 / (TOTAL_SPAN - 1);
/** How far inside its share of the lap a shot and its words stay, in lap progress: a hair, so that rounding never
    puts them on the wrong side of a line. */
const INSIDE = 0.004 / (TOTAL_SPAN - 1);

const degrees = (a: number) => (a * 180) / Math.PI;
const angle = (p: Vec3) => degrees(Math.atan2(p[0], p[2]));
/** The way round the car from one place to another, in degrees, the shorter way. */
export const turnBetween = (a: Vec3, b: Vec3) => ((((angle(b) - angle(a)) % 360) + 540) % 360) - 180;

/** Nearer than this to the car's middle, in metres, a place is on no side of it. */
const MIDST = 0.5;
const off = (p: Vec3) => Math.hypot(p[0], p[2]);
/** How far round the car a swing from one place to another goes, in degrees: not at all into its middle, or out of it. */
export const swungBetween = (a: Vec3, b: Vec3) => (Math.min(off(a), off(b)) < MIDST ? 0 : turnBetween(a, b));

const away = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Half the height of what a shot shows, where it looks, in metres. */
const shows = ({ pos, look, fov }: Pose) => away(pos, look) * Math.tan((fov * Math.PI) / 360);

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const between = (x: number, a: number, b: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** The camera `k` of the way from one shot to another: round the car, and over what stands in its way. It keeps
    its distance while it goes round, and comes in (or goes out) at the nearer end. Into the car's middle, and out of it,
    it goes straight. */
export function blend(a: Pose, b: Pose, k: number): Pose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const [ra, rb] = [off(a.pos), off(b.pos)];
  const turn = swungBetween(a.pos, b.pos);
  const straight = Math.min(ra, rb) < MIDST;
  const [round, reach] = ra > rb ? [between(k, 0, 0.86), between(k, 0.3, 1)] : [between(k, 0.14, 1), between(k, 0, 0.7)];
  const from = angle(straight && ra < rb ? b.pos : a.pos);
  const to = ((from + turn * round) * Math.PI) / 180;
  const r = lerp(ra, rb, reach);
  // Over the wings and the wheels, on a way round that passes close by them.
  const over = (straight ? 1 : Math.min(1, Math.abs(turn) / 90)) * 0.55 * Math.sin(Math.PI * k);
  const look = between(k, 0, 1);
  // The nearer end is a little to one side of the straight way: that much is made up as it goes.
  const aside = (p: Vec3, far: number, share: number, i: 0 | 2) => (straight ? (p[i] - far * (i ? Math.cos(to) : Math.sin(to))) * share : 0);
  const [x, z] = ([0, 2] as const).map((i) => aside(a.pos, ra, 1 - look, i) + aside(b.pos, rb, look, i));
  // To the whole car, far off through a long lens, and back: the car grows or shrinks all the way there, as if the lens and
  // the camera were one.
  const pos: Vec3 = [r * Math.sin(to) + x, lerp(a.pos[1], b.pos[1], look) + over, r * Math.cos(to) + z];
  const mix = (x: Vec3, y: Vec3): Vec3 => [lerp(x[0], y[0], look), lerp(x[1], y[1], look), lerp(x[2], y[2], look)];
  const aim = mix(a.look, b.look);
  const lens = Math.max(ra, rb) > LONG ? 2 * degrees(Math.atan(Math.exp(lerp(Math.log(shows(a)), Math.log(shows(b)), look)) / away(pos, aim))) : lerp(a.fov, b.fov, look);
  return {
    pos,
    look: aim,
    fov: lens,
    roll: lerp(a.roll, b.roll, look),
    focus: lerp(a.focus, b.focus, look),
    deep: lerp(a.deep, b.deep, look),
    shift: lerp(a.shift, b.shift, look),
  };
}

export type Swings = {
  /** Which stretch of the lap between two lines the camera and the words are in. */
  readonly zone: number;
  /** Where in that stretch they are, as lap progress. */
  readonly seen: number;
  readonly pose: Pose;
  /** Whether it is on its way round, and how fast across the picture (−1 to 1): the blur of it. */
  readonly busy: boolean;
  readonly rush: number;
  /** Brings it up to date: where the scroll is, where the lap is (which follows it), and `dt` seconds since the
      last. `jumped`: the lap was put there, so the camera is too. */
  step(target: number, value: number, dt: number, jumped: boolean): void;
};

export function createSwings(): Swings {
  let zone = 0;
  let seen = 0;
  let age = Infinity;
  let from: Pose = PATH(0);
  let pose: Pose = from;
  let turn = 0;
  const place = (value: number) => {
    const low = zone === 0 ? 0 : LINES[zone - 1].at + INSIDE;
    const high = zone === LINES.length ? 1 : LINES[zone].at - INSIDE;
    seen = Math.min(high, Math.max(low, value));
  };
  return {
    get zone() {
      return zone;
    },
    get seen() {
      return seen;
    },
    get pose() {
      return pose;
    },
    get busy() {
      return age < SWING;
    },
    get rush() {
      if (age >= SWING) return 0;
      const x = age / SWING;
      return 4 * x * (1 - x) * Math.min(1, Math.max(-1, turn / 120));
    },
    step(target, value, dt, jumped) {
      if (jumped) {
        zone = zoneAt(value);
        place(value);
        age = Infinity;
        pose = PATH(seen);
        return;
      }
      const want = zoneAt(target);
      const was = zone;
      while (zone < want && value >= chapterStart(LINES[zone].stop) + SETTLED) zone++;
      while (zone > want && value <= chapterStart(LINES[zone - 1].stop + 1) - SETTLED) zone--;
      place(value);
      if (zone !== was) {
        from = pose;
        age = 0;
        turn = swungBetween(from.pos, PATH(seen).pos);
      } else age += Math.min(Math.max(dt, 0), 0.1);
      pose = age < SWING ? blend(from, PATH(seen), age / SWING) : PATH(seen);
    },
  };
}
