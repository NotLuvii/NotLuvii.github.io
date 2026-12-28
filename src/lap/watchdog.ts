import { LIGHT_FPS, SLACK_MS } from "./ambient";
import { isLight, type Tier } from "./tier";

/* Notices a device that can't keep up while the lap moves, and asks for less: one quality tier down at a
   time, and at the lowest, the basic portfolio's offer. It never asks for more again: a tier that comes
   and goes is worse than a steady lower one. */

/** The moving frames each decision is made on: a second of them at 60 a second. */
const WINDOW = 60;
/** Or fewer, on a device so slow that they take this long, in ms: it shouldn't have to wait for all of them. */
const PATIENCE = { ms: 4500, frames: 10 };
/** Longer than this between two frames is a pause (another tab, a sleeping laptop), not a frame. */
const PAUSE_MS = 2000;
/** High and med hold 60 a second: just under that, fewer pixels are hardly missed. */
const FULL_SLOW_MS = 1000 / 54;
/** After that it is effects that go, and only from a device that struggles: under 45 a second. */
const SLOW_MS = 1000 / 45;
/** The light tiers draw 30 a second at most: more than this between frames, and they aren't managing them. */
const LOW_SLOW_MS = 36;
/** Slower than this isn't a screen's refresh but a busy page, misread as one. */
const MAX_REFRESH_MS = 1000 / 48;

const BELOW: Partial<Record<Tier, Tier>> = { high: "med", med: "lean", lean: "low", low: "min" };

/** The least the low tier's cap lets through between frames on this screen: a whole number of refreshes,
    so 40 ms on a 75 Hz screen, where two refreshes fall just short of the cap. */
const lowBest = (refreshMs: number) => {
  const refresh = Math.min(refreshMs, MAX_REFRESH_MS);
  return Math.ceil((1000 / LIGHT_FPS - SLACK_MS) / refresh) * refresh;
};

/** Longer than this between frames, and a tier isn't holding what it should. */
const limit = (tier: Tier, refreshMs: number) => {
  if (isLight(tier)) return Math.max(LOW_SLOW_MS, lowBest(refreshMs) * 1.08);
  return tier === "lean" ? SLOW_MS : Math.max(FULL_SLOW_MS, Math.min(refreshMs, MAX_REFRESH_MS) * 1.08);
};

export type Watchdog = {
  /** The time between two drawn frames that both moved, and the screen's refresh as learnt. */
  sample(intervalMs: number, refreshMs?: number): "keep" | { drop: Tier } | "offer";
  readonly tier: Tier;
};

export function createWatchdog(start: Tier): Watchdog {
  let tier = start;
  let offered = false;
  let recent: number[] = [];
  return {
    get tier() {
      return tier;
    },
    sample(intervalMs, refreshMs = 1000 / 60) {
      if (offered || !(intervalMs <= PAUSE_MS)) return "keep";
      recent.push(intervalMs);
      const tired = recent.length >= PATIENCE.frames && recent.reduce((a, b) => a + b, 0) >= PATIENCE.ms;
      if (recent.length < WINDOW && !tired) return "keep";
      const median = recent.sort((a, b) => a - b)[recent.length >> 1];
      recent = [];
      const below = BELOW[tier];
      if (median <= limit(tier, refreshMs)) return "keep";
      if (below) {
        tier = below;
        return { drop: below };
      }
      offered = true;
      return "offer";
    },
  };
}
