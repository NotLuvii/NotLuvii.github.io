import { lap } from "../content";
import type { StopId } from "./chapters";
import { ALL_FX, type FxName } from "./look/fx";
import type { Tier } from "./tier";

/** The debug flags in the address (spec 6.5). */
export type Flags = { s?: number; q?: Tier; clean: boolean; perf: boolean; chapter?: StopId; force3d: boolean; fx?: FxName[] | "none"; grade?: "none"; still: boolean; time?: number; watchdog?: true | number; pages?: "css" };

const TIER_NAMES: readonly string[] = ["min", "low", "lean", "med", "high"];
const STOP_IDS: readonly string[] = lap.stops.map((s) => s.id);

/** Read the flags from a query string; values it doesn't know are left out. */
export function parseFlags(search: string): Flags {
  const p = new URLSearchParams(search);
  // ?still: time stands still (no grain, dust or breathing between frames), for stills and comparisons.
  const flags: Flags = { clean: p.has("clean"), perf: p.has("perf"), force3d: p.has("force3d"), still: p.has("still") };
  const q = p.get("q");
  if (q && TIER_NAMES.includes(q)) flags.q = q as Tier;
  const s = p.get("s");
  if (s && /^\d+$/.test(s)) flags.s = Number(s);
  const chapter = p.get("chapter");
  if (chapter && STOP_IDS.includes(chapter)) flags.chapter = chapter as StopId;
  // ?fx=tone,bloom: only these passes (for comparing the look a pass at a time); ?fx=none: none.
  const fx = p.get("fx");
  if (fx === "none") flags.fx = "none";
  else if (fx) flags.fx = fx.split(",").filter((n): n is FxName => (ALL_FX as readonly string[]).includes(n));
  // ?grade=none: every chapter without its grade (for comparing what the grades do).
  if (p.get("grade") === "none") flags.grade = "none";
  // ?time=12.5: the clock starts at 12.5 s (with ?still, it stays there): stills of a later moment.
  const time = Number(p.get("time") ?? NaN);
  if (p.get("time") && Number.isFinite(time) && time >= 0) flags.time = time;
  // ?pages=css: the words' pages are turned by CSS even where the browser could hand them to the picture (panes.ts).
  if (p.get("pages") === "css") flags.pages = "css";
  // ?watchdog: watch for slow frames even where a flag chose the tier; ?watchdog=40: and take every moving
  // frame as 40 ms (for tests, and to see the lap drop a tier).
  if (p.has("watchdog")) {
    const ms = Number(p.get("watchdog"));
    flags.watchdog = ms > 0 && Number.isFinite(ms) ? ms : true;
  }
  return flags;
}

/** The basic page's old section ids, and where each now is on the lap: old links still land. */
export const LEGACY: Record<string, string> = { work: "f1-simulator", top: "grid", more: "pit-lane", try: "scam-detection" };

/** Where an address's #hash starts the lap: the id it names, or where an old id now is. */
export function startId(hash: string): string {
  const id = hashId(hash);
  return LEGACY[id] ?? id;
}

/** The id an address's #hash names, decoded. A malformed one (a stray "%") is kept as it is: it names
    nothing, and the lap starts as if there were none. */
export function hashId(hash: string): string {
  const raw = hash.replace(/^#/, "");
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
