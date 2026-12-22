import { lap } from "../../content";
import { chapterAt } from "../chapters";
import type { Vec3 } from "../keyframes";
import { LANDMARKS } from "../landmarks";
import { PATH } from "../path";
import { COVER, coverSpot, PROPS } from "../world/placement";

/** Something the lap loads after its first frame, as one piece: its files (paths under the site's root),
    the chapters it's seen in (lap order, 0 the grid), and its bytes as the build measured them. */
export type Part = { id: string; kind: "prop" | "photo" | "surfaces"; files: string[]; chapters: number[]; bytes: number };

/** The scanned surfaces seen all round the lap (the track's asphalt, the walls' concrete, the verges'
    ground, and the night sky the asphalt reflects), and the pit lane's asphalt, seen only there. */
const SURFACES = {
  lap: ["asphalt_track", "brushed_concrete", "forest_ground_04"],
  pit: ["asphalt_pit_lane"],
};
const maps = (id: string) => ["color", "normal", "rough"].map((m) => `textures/${id}-${m}.ktx2`);
const ALL_CHAPTERS = lap.stops.map((_, i) => i);

const stopIndex = (id: string) => lap.stops.findIndex((s) => s.id === id);

const SAMPLES = 1000;
let along: Vec3[] | undefined;

/** The chapter the camera is in where its path passes nearest `pos` (on the ground plane). */
export function chapterNear(pos: Vec3): number {
  along ??= Array.from({ length: SAMPLES + 1 }, (_, i) => PATH(i / SAMPLES).pos);
  let best = 0;
  let bestD = Infinity;
  along.forEach((q, i) => {
    const d = (q[0] - pos[0]) ** 2 + (q[2] - pos[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return chapterAt(best / SAMPLES).index;
}

/** Everything the lap loads after its first frame, in parts: each prop file where its landmarks stand,
    each photo where it hangs, then the surfaces. A size the build didn't record counts 0. */
export function lapParts(input: { photos: { id: string; file: string; at: Vec3 }[]; sizes: Record<string, number> }): Part[] {
  const weigh = (files: string[]) => files.reduce((s, f) => s + (input.sizes[f] ?? 0), 0);
  const part = (id: string, kind: Part["kind"], files: string[], chapters: number[]): Part => ({ id, kind, files, chapters, bytes: weigh(files) });

  const props = PROPS.map((p) => {
    const chapters = [...new Set(LANDMARKS.filter((l) => p.kinds.includes(l.kind)).map((l) => stopIndex(l.stop)))].sort((a, b) => a - b);
    return part(`prop:${p.name}`, "prop", [`models/${p.file}`], chapters);
  });
  const cover = part(`prop:${COVER.name}`, "prop", [`models/${COVER.file}`], [chapterNear(coverSpot().position)]);
  const photos = input.photos.map((p) => part(`photo:${p.id}`, "photo", [`photos/${p.file}`], [chapterNear(p.at)]));
  return [
    ...props,
    cover,
    ...photos,
    part("surfaces:lap", "surfaces", [...SURFACES.lap.flatMap(maps), "textures/moonless_golf.hdr"], ALL_CHAPTERS),
    part("surfaces:pit", "surfaces", SURFACES.pit.flatMap(maps), [stopIndex("pit-lane")]),
  ];
}

const readJson = (doc: Document, id: string): unknown => {
  try {
    return JSON.parse(doc.getElementById(id)?.textContent ?? "");
  } catch {
    return undefined;
  }
};

/** The sizes the build wrote into the page (`#lap-sizes`): nothing when they're missing or malformed. */
export function readSizes(doc: Document): Record<string, number> {
  const v = readJson(doc, "lap-sizes");
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, number>) : {};
}

/** A photo and the slot it hangs on: 0–11 the hoarding boards, then the paddock's walls, left to right. */
export type PhotoSlot = { id: string; file: string; slot: number };

/** The photos the build wrote into the page (`#lap-photos`): nothing when they're missing or malformed. */
export function readPhotos(doc: Document): PhotoSlot[] {
  const v = readJson(doc, "lap-photos");
  if (!Array.isArray(v)) return [];
  return v.filter((p): p is PhotoSlot => typeof p?.id === "string" && typeof p.file === "string" && Number.isInteger(p.slot));
}
