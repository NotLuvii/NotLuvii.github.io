import type { Cue } from "./cues";

/* Every sound on the site is an MP3 in ./files. The site's own (`site-…`, rendered by `npm run sounds:site`) are
   always there; Luvneet's recordings, the song, the V10 and what the garage sounds like, play in their place or beside
   them where they have been put in by `npm run sounds`. This module is only in the sound's own chunk, and nothing here
   is fetched before sound is turned on. */

/** The recordings the site can use, by the name each is saved under. */
export const SOUNDS = ["music", "music-paddock", "v10-idle", "v10-low", "v10-high", "v10-launch", "car-drop", "wheel-gun", "air-jack", "garage", "pass-by"] as const;
/** The site's own: its music, the lap's moments, the interface. */
export const SITE_SOUNDS = [
  "site-music",
  "site-music-paddock",
  "site-sector",
  "site-verdict",
  "site-screen",
  "site-finish",
  "site-light",
  "site-launch",
  "site-landing",
  "site-click",
  "site-open",
  "site-close",
] as const;
export type SoundName = (typeof SOUNDS)[number] | (typeof SITE_SOUNDS)[number];

/** How loud each one-shot is played. The files are all as loud as they go; `npm run sounds:site` prints the site's. */
export const LEVELS: Partial<Record<SoundName, number>> = {
  "v10-launch": 0.32,
  "car-drop": 0.32,
  "wheel-gun": 0.32,
  "air-jack": 0.32,
  "pass-by": 0.32,
  "site-sector": 0.279,
  "site-verdict": 0.315,
  "site-screen": 0.047,
  "site-finish": 0.233,
  "site-light": 0.141,
  "site-launch": 0.217,
  "site-landing": 0.361,
  "site-click": 0.048,
  "site-open": 0.035,
  "site-close": 0.034,
};

/** The name of a file in ./files, if it is one of them. */
export const soundName = (path: string): SoundName | undefined => [...SOUNDS, ...SITE_SOUNDS].find((n) => path.endsWith(`/${n}.mp3`));

const found = import.meta.glob<string>("./files/*.mp3", { eager: true, query: "?url", import: "default" });
/** The addresses of those that are there. */
export const FILES: Partial<Record<SoundName, string>> = Object.fromEntries(
  Object.entries(found).flatMap(([path, url]) => {
    const name = soundName(path);
    return name ? [[name, url]] : [];
  }),
);

/** The sound of one of the lap's moments: the recording of it, if it is there, or the site's own. `index` is which
    project's screen has come round. */
export function sampleFor(cue: Cue, index: number, there: (name: SoundName) => boolean): SoundName | undefined {
  const names: Record<Cue, SoundName[]> = {
    sector: ["site-sector"],
    verdict: ["site-verdict"],
    garage: [index === 0 ? "air-jack" : "wheel-gun", "site-screen"],
    finish: ["pass-by", "site-finish"],
    light: ["site-light"],
    launch: ["v10-launch", "site-launch"],
    drop: ["car-drop", "site-landing"],
  };
  return names[cue].find(there);
}
