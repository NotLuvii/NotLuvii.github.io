import { lap } from "../../content";
import { isLight, type Tier } from "../tier";

/** Something the lap loads after its first frame, as one piece: its files (paths under the site's root),
    the chapters it's seen in (lap order, 0 the grid), and its bytes as the build measured them. */
export type Part = { id: "car" | "asphalt" | "camera"; files: string[]; chapters: number[]; bytes: number };

const ALL_CHAPTERS = lap.stops.map((_, i) => i);
const stopIndex = (id: string) => lap.stops.findIndex((s) => s.id === id);

/** Everything the lap loads after its first frame, in parts: the car (a lighter one on the low tier) with its
    shadow, the asphalt's grain, and the vehicle counter's camera. A size the build didn't record counts 0. */
export function lapParts(input: { tier: Tier; sizes: Record<string, number> }): Part[] {
  const part = (id: Part["id"], files: string[], chapters: number[]): Part => ({ id, files, chapters, bytes: files.reduce((s, f) => s + (input.sizes[f] ?? 0), 0) });
  return [
    part("car", [isLight(input.tier) ? "models/car-light.glb" : "models/car.glb", "models/car-shadow.webp"], ALL_CHAPTERS),
    part("asphalt", ["textures/asphalt_track-normal.ktx2", "textures/asphalt_track-rough.ktx2"], ALL_CHAPTERS),
    part("camera", ["models/camera.glb"], [stopIndex("vehicle-counter")]),
  ];
}

/** The sizes the build wrote into the page (`#lap-sizes`): nothing when they're missing or malformed. */
export function readSizes(doc: Document): Record<string, number> {
  try {
    const v: unknown = JSON.parse(doc.getElementById("lap-sizes")?.textContent ?? "");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}
