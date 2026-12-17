import { chapterAt } from "../chapters";
import { KMH_PER_PROGRESS } from "../hud";

/** The speed warp at every chapter line (spec 5.3): it hides the change of world. It lasts `seconds`,
    fires at most once per `cooldown`, and is at full strength at `fullSpeed` (lap progress per second):
    the speed readout's top, 360 km/h. */
export const WARP = { seconds: 0.45, cooldown: 0.6, fullSpeed: 360 / KMH_PER_PROGRESS };

/** How many chapter lines lie between two points of the lap, either way. */
export const linesBetween = (t0: number, t1: number) => Math.abs(chapterAt(t1).index - chapterAt(t0).index);

export type Warp = {
  /** Advances by `dt` seconds to lap progress `t` at `velocity`, and returns the warp's strength (0–1).
      `jumped`: the lap went straight there (a deep link, a map link, the page settling), so no warp. */
  step(t: number, velocity: number, dt: number, jumped: boolean): number;
  readonly active: boolean;
};

export function createWarp(): Warp {
  let last: number | undefined;
  let peak = 0;
  let age = Infinity;
  let since = Infinity;
  let strength = 0;
  return {
    step(t, velocity, dt, jumped) {
      age += dt;
      since += dt;
      const crossed = last !== undefined && !jumped && linesBetween(last, t) > 0;
      last = t;
      if (crossed && since >= WARP.cooldown) {
        peak = Math.min(1, Math.abs(velocity) / WARP.fullSpeed);
        age = 0;
        since = 0;
      }
      // Struck at once, then eased out.
      const x = age / WARP.seconds;
      strength = x < 1 ? peak * (1 - x) * (1 - x) : 0;
      return strength;
    },
    get active() {
      return strength > 0;
    },
  };
}
