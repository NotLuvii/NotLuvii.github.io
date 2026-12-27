/* The song from one of the site's pages to the next: each is a page of its own, so the player starts anew, and is put
   where the song would be had it never stopped. Kept for the visit, in the tab. */

const KEY = "lap-song";
/** Gone for no longer than this, in ms, the visitor is still on their way from one page to the next. */
const NEXT_MS = 10_000;

export type Place = { lap?: number; paddock?: number };
type Kept = { at: number; songs: Place; on: boolean };

const seconds = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

function read(storage: Pick<Storage, "getItem"> | null): Kept | undefined {
  try {
    const k = JSON.parse(storage?.getItem(KEY) ?? "null") as Partial<Kept> | null;
    if (!k || !k.songs) return undefined;
    const songs: Place = {};
    for (const s of ["lap", "paddock"] as const) if (seconds(k.songs[s])) songs[s] = k.songs[s];
    return { at: seconds(k.at) ? k.at : NaN, songs, on: k.on === true };
  } catch {
    return undefined;
  }
}

/** Leaves word of where each song is as the page goes; one this page doesn't have keeps the place it had. `on`:
    whether sound was playing. Never throws. */
export function leavePlace(storage: Pick<Storage, "getItem" | "setItem"> | null, songs: Place, now: number, on = true): void {
  try {
    const kept: Kept = { at: now, songs: { ...read(storage)?.songs, ...songs }, on };
    storage?.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Blocked: the next page starts the song from its beginning.
  }
}

/** Where each song goes on from, in seconds; `straight`: the visitor comes straight from another of the site's pages,
    where it was playing. Never throws. */
export function takePlace(storage: Pick<Storage, "getItem"> | null, now: number): { songs: Place; straight: boolean } {
  const kept = read(storage);
  if (!kept) return { songs: {}, straight: false };
  const gone = now - kept.at;
  const straight = kept.on && gone >= 0 && gone <= NEXT_MS;
  if (!straight) return { songs: kept.songs, straight };
  // The millisecond is enough, and its sums stay tidy.
  const on = (s: number) => Math.round(s * 1000 + gone) / 1000;
  return { songs: Object.fromEntries(Object.entries(kept.songs).map(([k, s]) => [k, on(s)])), straight };
}
