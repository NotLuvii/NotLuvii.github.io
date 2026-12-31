import { Euler, Quaternion, Vector3 } from "three";
import type { Vec3 } from "../keyframes";

/* How the car floats wherever there is no ground: barely moving, as a thing does in space. It bobs up and down, sways and rolls
   about its middle, never quite the same way twice; it turns to face the pointer, late, a little too far, and
   back; and once it is in pieces each piece has a drift of its own. All in its own time, as nothing holds it. */

/** The most it drifts by itself: metres each way, and radians of nose, heading and roll. */
export const DRIFT = { shift: [0.02, 0.046, 0.022] as Vec3, turn: [0.017, 0.024, 0.02] as Vec3 };
/** The most it turns to the pointer, in radians: sideways, up and down, and over as it swings. */
export const FACE = { side: 0.17, up: 0.085, bank: 0.04 };
/** How much of its drift is left when it is wide open, as the skills' lines go to its parts then; and of its turn. */
export const OPEN_SHARE = 0.28;
export const OPEN_FACE = 0.62;
/** The most a loose piece drifts, in metres and radians. */
const LOOSE = { shift: 0.018, turn: 0.036 };
/** The point it turns about: the middle of the car, off the ground. */
export const MIDDLE = new Vector3(0, 0.5, 0);

/** How far its wheels hang down from it in the air, in metres. */
export const DROOP = 0.055;
/** How far it noses down and leans as it falls, in radians. */
export const [NOSE, LEAN] = [0.07, 0.025];

/** Two slow waves whose periods don't meet, -1 to 1. */
const wave = (time: number, period: number, off: number) => 0.7 * Math.sin((2 * Math.PI * time) / period + off) + 0.3 * Math.sin((2 * Math.PI * time) / (period * 0.618) + off * 2);

/** How it hangs now. `free`: how far it is let go of, 0–1. `shift`, `turn`: its drift. `face`: how far it is turned
    to the pointer, side to side and up and down, and how it banks as it swings (about -1 to 1 each). */
export type Hang = { free: number; shift: Vec3; turn: Vec3; face: Vec3 };
export const HELD: Hang = { free: 0, shift: [0, 0, 0], turn: [0, 0, 0], face: [0, 0, 0] };

/** Where it has drifted to at `time` seconds, `free` of the way let go of and `open` of the way apart. `calm`: the
    share of the drift there is room for. */
export function hang(time: number, free: number, open: number, face: Vec3, calm = 1): Hang {
  if (free <= 0) return HELD;
  const k = free * (1 - (1 - OPEN_SHARE) * open);
  const f1 = free * (1 - (1 - OPEN_FACE) * open);
  const drift = (most: Vec3, periods: Vec3, off: number) => most.map((m, i) => m * k * calm * wave(time, periods[i], off + i * 1.7)) as unknown as Vec3;
  return { free, shift: drift(DRIFT.shift, [8.9, 5.6, 10.3], 0), turn: drift(DRIFT.turn, [7.7, 12.1, 9.1], 1.1), face: face.map((f) => f * f1) as unknown as Vec3 };
}

/** How much of all that there is room for, 0–1, with what the camera looks at `far` metres off: all of it where the car
    is seen whole; little close up, where the part that is shown has to stay in the picture; none while it falls or flies
    (`flood`: how fast), or the camera goes through it (`inside`). */
const [CLOSE, WHOLE] = [2.6, 4.6];
const LEAST = 0.21;
const soft = (x: number) => ((k) => k * k * (3 - 2 * k))(Math.min(1, Math.max(0, x)));
export const roam = (far: number, flood: number, inside: number) => (LEAST + (1 - LEAST) * soft((far - CLOSE) / (WHOLE - CLOSE))) * (1 - soft(1.6 * flood)) * (1 - inside);

/** Over a project's name (`over`, 0–1) it has the menu above it and the name under it: it turns from side to side there,
    and tips to the pointer only a little. */
const OVER = { side: 0.55, up: 0.25, drift: 0.8 };
export function overName(face: Vec3, calm: number, over: number): { face: Vec3; calm: number } {
  const share = (k: number) => 1 - (1 - k) * over;
  return { face: [face[0] * share(OVER.side), face[1] * share(OVER.up), face[2] * share(OVER.side)], calm: calm * share(OVER.drift) };
}

/** Turned to the right, its tail comes towards the words at its left: once it is `open` it turns this share as far that
    way, less among the skills, where the words are nearer, than with the words only `beside` it (0–1). */
const [AMONG, BY] = [0.2, 0.7];
export const roomFor = (face: Vec3, open: number, beside: number): Vec3 => [face[0] > 0 ? face[0] * (1 - (1 - AMONG - (BY - AMONG) * beside) * open) : face[0], face[1], face[2]];

/** One loose piece's own drift, `i` telling them apart. */
export function loose(time: number, i: number, amount: number): { shift: Vec3; turn: Vec3 } {
  const at = (most: number, off: number) => [0, 1, 2].map((a) => most * amount * wave(time, 6.1 + ((i * 5 + a * 3) % 7) * 0.9, i * 2.4 + a * 1.9 + off)) as unknown as Vec3;
  return { shift: at(LOOSE.shift, 0), turn: at(LOOSE.turn, 0.8) };
}

const across = new Vector3();
const ahead = new Vector3();
const UP = new Vector3(0, 1, 0);
const turned = new Quaternion();
const q = new Quaternion();
const e = new Euler();

/** Puts what stands at `pos`, facing `facing`, where it hangs. `eye`: where it is seen from, as the pointer's
    sides are the picture's. */
export function float(h: Hang, eye: Vec3, pos: Vector3, facing: Quaternion): void {
  if (h.free <= 0) return;
  ahead.set(-eye[0], 0, -eye[2]).normalize();
  across.crossVectors(ahead, UP);
  turned.setFromAxisAngle(ahead, h.face[2] * FACE.bank);
  turned.multiply(q.setFromAxisAngle(across, h.face[1] * FACE.up));
  turned.multiply(q.setFromAxisAngle(UP, h.face[0] * FACE.side));
  turned.multiply(q.setFromEuler(e.set(...h.turn, "YXZ")));
  pos.sub(MIDDLE).applyQuaternion(turned).add(MIDDLE);
  pos.x += h.shift[0];
  pos.y += h.shift[1];
  pos.z += h.shift[2];
  facing.premultiply(turned);
}

/** The swing of a thing with weight and nothing to rub against: a loose spring after the pointer. */
const [RATE, DRAG] = [2.7, 0.55];
/** The furthest past the pointer it swings, as a share of the way there. */
export const PAST = Math.exp((-Math.PI * DRAG) / Math.sqrt(1 - DRAG * DRAG));
const STEP = 1 / 240;

export class Swing {
  x = 0;
  y = 0;
  private vx = 0;
  private vy = 0;

  step(tx: number, ty: number, dt: number): void {
    for (let left = Math.min(Math.max(dt, 0), 0.25); left > 1e-9; left -= STEP) {
      const h = Math.min(STEP, left);
      this.vx += (RATE * RATE * (tx - this.x) - 2 * DRAG * RATE * this.vx) * h;
      this.vy += (RATE * RATE * (ty - this.y) - 2 * DRAG * RATE * this.vy) * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
    }
    if (!this.busy(tx, ty)) [this.x, this.y, this.vx, this.vy] = [tx, ty, 0, 0];
  }

  /** It is still on its way. */
  busy(tx: number, ty: number): boolean {
    return Math.abs(tx - this.x) + Math.abs(ty - this.y) + Math.abs(this.vx) + Math.abs(this.vy) > 2e-3;
  }

  /** Side to side, up and down, and how it banks into its swing. */
  get face(): Vec3 {
    return [this.x, this.y, Math.max(-1, Math.min(1, this.vx / 2.5))];
  }
}

/** The most the front wheels steer, in radians. */
const LOCK = 0.3;
/** Where the car stands, its front wheels turn to the pointer, `x` -1 to 1 across the picture, seen from `eye`: most
    from ahead or behind, and not at all from the side, where the picture's sides are the car's ends. */
export function steer(x: number, eye: Vec3): number {
  return (LOCK * Math.max(-1, Math.min(1, x)) * eye[2]) / Math.max(Math.hypot(eye[0], eye[2]), 1e-3);
}
