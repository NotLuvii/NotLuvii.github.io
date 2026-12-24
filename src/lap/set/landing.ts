import { LAND } from "../look/passage";

/* The car's landing after a drop. The fall follows the scroll, but what hits the ground doesn't wait for a
   hand: from the moment it touches down, the body sinks on its suspension and settles, the light runs out over
   the floor and the spray flies in their own time, as the finish's launch does. */

/** How long it all takes, in seconds. */
export const LASTS = 1.5;
/** The body on its springs: how deep the first bounce goes (metres), how fast it swings and how soon it is still. */
const [DEEP, SWING, CALM] = [0.095, 15, 6.5];
/** The furthest the lap may move in one frame and still have fallen there, in screens: more is a jump. */
const NEAR = 0.7;
/** With time held still, this many seconds pass in a screen of scroll. */
const PER_SCREEN = LASTS / 0.35;

export type Landing = {
  /** Seconds since it touched down; NaN when it hasn't, or has settled. */
  since: number;
  /** How far the body has sunk on its wheels, in metres (less than 0: risen). */
  sink: number;
  /** The chapter line it came down past, while it settles. */
  line?: number;
  /** It is still settling, without any more scrolling. */
  busy: boolean;
};

const NONE: Landing = { since: NaN, sink: 0, busy: false };
function at(since: number, busy: boolean, line: number | undefined): Landing {
  if (since >= LASTS) return NONE;
  // It fades out to nothing by the end, so the last frame doesn't jump.
  const rest = 1 - (since / LASTS) ** 4;
  return { since, sink: DEEP * Math.exp(-CALM * since) * Math.sin(SWING * since) * rest, busy, line };
}

export function createLanding() {
  let since = NaN;
  let was: { line: number | undefined; x: number } = { line: undefined, x: NaN };
  return {
    /** The lap is `x` screens past chapter line `line` (none, where the car drives), `dt` seconds on. `cut`: it was put
        there at once, so nothing fell. */
    step(line: number | undefined, x: number, dt: number, cut = false): Landing {
      const falls = line !== undefined && line === was.line && was.x < LAND && x >= LAND && x - was.x < NEAR;
      // A frame late: it touched down somewhere within the last one.
      if (falls && !cut) since = Math.min(dt, 1 / 30);
      else if (line === undefined || line !== was.line || x < LAND) since = NaN;
      else since += Math.min(dt, 0.1);
      was = { line, x };
      if (!(since < LASTS)) since = NaN;
      return Number.isNaN(since) ? NONE : at(since, true, line);
    },
    /** The same with time held still (?still): only where the scroll is. */
    still(line: number | undefined, x: number): Landing {
      was = { line, x };
      since = NaN;
      return line === undefined || x < LAND ? NONE : at((x - LAND) * PER_SCREEN, false, line);
    },
  };
}
