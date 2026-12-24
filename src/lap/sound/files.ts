import type { Cue } from "./cues";

/* Luvneet's own recordings: the song, the V10 and what the garage sounds like. `npm run sounds` makes the
   site's copies in ./files from the originals in Documents/Portfolio sounds; any that isn't there leaves the
   sound made in the browser in its place. This module is only in the sound's own chunk, and nothing here is
   fetched before sound is turned on. */

/** Every file the site can use, by the name it is saved under. */
export const SOUNDS = ["music", "music-paddock", "v10-idle", "v10-low", "v10-high", "v10-launch", "v10-downshift", "car-drop", "wheel-gun", "air-jack", "garage", "pass-by"] as const;
export type SoundName = (typeof SOUNDS)[number];

/** The name of a file in ./files, if it is one of them. */
export const soundName = (path: string): SoundName | undefined => SOUNDS.find((n) => path.endsWith(`/${n}.mp3`));

const found = import.meta.glob<string>("./files/*.mp3", { eager: true, query: "?url", import: "default" });
/** The addresses of those that are there. */
export const FILES: Partial<Record<SoundName, string>> = Object.fromEntries(
  Object.entries(found).flatMap(([path, url]) => {
    const name = soundName(path);
    return name ? [[name, url]] : [];
  }),
);

/** The recording for one of the lap's moments; `index` is which project's screen has come round. */
export function sampleFor(cue: Cue, index: number): SoundName | undefined {
  if (cue === "garage") return index === 0 ? "air-jack" : "wheel-gun";
  return ({ launch: "v10-launch", drop: "car-drop", downshift: "v10-downshift", finish: "pass-by" } as Partial<Record<Cue, SoundName>>)[cue];
}
