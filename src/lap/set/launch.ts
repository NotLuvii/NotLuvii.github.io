/* The finish: five columns of lamps, one for each step of the scroll, then lights out. The lamps follow the
   scroll, at a pace that can be counted; the launch, once called, runs in real time as a car's does, past a
   camera that stays still, and the picture goes to black after it. Scrolling back undoes it. */

/** In screens of scroll from the chapter's start: where the first lamps light, and the step to the next
    (about one notch of a mouse wheel). */
export const LIGHTS_AT = 0.72;
export const STEP = 0.1;
/** The sixth step: lights out. */
export const GO_AT = LIGHTS_AT + 5 * STEP;
/** The least time between two columns, and that all five hold, in seconds. */
export const PACE = 0.2;
const HOLD = 0.45;
/** How hard it pulls away, m/s². */
const PULL = 13;
/** Seconds from lights out: when the picture starts to go, and is gone. */
const FADES: [number, number] = [0.9, 2.3];
/** Undone, it runs back this much faster. */
const REWIND = 2.5;

export type Launch = {
  /** Columns lit, 0–5. */
  lit: number;
  /** Metres the car has gone, and metres its wheels have turned: they spin first. */
  gone: number;
  spun: number;
  /** Its speed, km/h. */
  speed: number;
  /** How far its tail sits down under power, 0–1. */
  squat: number;
  /** 0 the picture, 1 black. */
  black: number;
  /** Something is still to happen without any more scrolling. */
  busy: boolean;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);

/** How many columns the scroll has called for, `s` screens into the chapter. */
const called = (s: number) => Math.min(5, Math.max(0, Math.floor((s - LIGHTS_AT) / STEP + 1)));

/** The finish `clock` seconds after lights out. */
function after(clock: number, busy: boolean): Launch {
  const gone = 0.5 * PULL * clock * clock;
  return {
    lit: 0,
    gone,
    spun: gone + 1.6 * (1 - Math.exp(-4 * clock)),
    speed: busy ? PULL * clock * 3.6 : 0,
    squat: smooth(clamp01(clock / 0.18)),
    black: smooth(clamp01((clock - FADES[0]) / (FADES[1] - FADES[0]))),
    busy,
  };
}
/** How long ago it was launched, `gone` metres on, in seconds. */
export const launchedFor = (gone: number) => Math.sqrt((2 * gone) / PULL);
const waiting = (lit: number, busy: boolean): Launch => ({ lit, gone: 0, spun: 0, speed: 0, squat: 0, black: 0, busy });

/** Which place in the chapter the finish answers to, in screens: the scroll itself once the camera has arrived,
    so that a notch of the wheel lights its lamps at once, and until then the camera's own. */
export const heard = (camera: number, scroll: number) => (camera > LIGHTS_AT - 0.35 ? scroll : camera);

export function createLaunch() {
  let lit = 0;
  let since = Infinity;
  let clock = 0;
  return {
    /** The finish `s` screens into its chapter, `dt` seconds on. Until the car is `there`, nothing starts. */
    step(s: number, dt: number, there = true): Launch {
      if (!there) {
        lit = clock = 0;
        return waiting(0, false);
      }
      // Nothing is drawn while it is black, nor while the graphics are lost: that time isn't the launch's.
      if (clock > 0) dt = Math.min(dt, clock === FADES[1] ? 1 / 30 : 0.25);
      const want = called(s);
      const go = s >= GO_AT;
      since += dt;
      if (clock > 0) {
        clock = go ? Math.min(FADES[1], clock + dt) : clock - dt * REWIND;
        if (clock > 0) return after(clock, !go || clock < FADES[1]);
        clock = 0;
        lit = want;
        since = 0;
      }
      if (lit > want) lit = want;
      else if (lit < want && since >= PACE) {
        lit++;
        since = 0;
      } else if (go && lit === 5 && since >= HOLD) {
        clock = Math.max(dt, 1e-3);
        return after(clock, true);
      }
      return waiting(lit, lit < want || go);
    },
    /** The same with time held still (?still): only where the scroll is. */
    still(s: number): Launch {
      lit = called(s);
      clock = s >= GO_AT ? FADES[1] * clamp01((s - GO_AT) / 0.1) : 0;
      return clock > 0 ? after(clock, false) : waiting(lit, false);
    },
  };
}
