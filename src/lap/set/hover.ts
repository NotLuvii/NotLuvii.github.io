import type { Vec3 } from "../keyframes";

/* How the car hangs in the air of the paddock: it drifts up and down, and rolls and noses a little about its
   middle, slowly and never quite the same way twice. In its own time, as nothing holds it. */

/** The most it drifts: metres up or down, and radians of nose and roll. */
export const DRIFT = { rise: 0.05, nose: 0.02, roll: 0.026 };

/** Two slow waves whose periods don't meet, -1 to 1. */
const wave = (time: number, period: number, off: number) => 0.7 * Math.sin((2 * Math.PI * time) / period + off) + 0.3 * Math.sin((2 * Math.PI * time) / (period * 0.618) + off * 2);

/** `level`: how far it has levelled out from its fall, 0–1. `rise`, `tip`: the drift. */
export type Hang = { level: number; rise: number; tip: Vec3 };

/** How far it noses down and leans as it falls, in radians. */
export const [NOSE, LEAN] = [0.07, 0.025];
/** How far it does now, `air` (0–1) of the way off the ground. */
export const tilt = (air: number, { level, tip }: Hang): [nose: number, lean: number] => [NOSE * air * (1 - level) + tip[0], LEAN * air * (1 - level) + tip[2]];

/** Where the drift has it at `time` seconds, `amount` of the way in the air (0–1). */
export function hang(time: number, amount: number): Hang {
  if (amount <= 0) return { level: 0, rise: 0, tip: [0, 0, 0] };
  return { level: amount, rise: DRIFT.rise * amount * wave(time, 6.4, 0), tip: [DRIFT.nose * amount * wave(time, 8.3, 1.1), 0, DRIFT.roll * amount * wave(time, 7.1, 2.3)] };
}
