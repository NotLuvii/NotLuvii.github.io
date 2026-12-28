/* The addresses of the songs. */

const recorded = import.meta.glob<string>("./files/music.mp3", { eager: true, query: "?url", import: "default" });
const own = import.meta.glob<string>("./files/site-music.mp3", { eager: true, query: "?url", import: "default" });
/** The address of the lap's song: Luvneet's, if it is there, or the site's own. By itself, as the page needs it the
    moment sound is chosen, before the sound's own code has come (iOS): only the address, nothing is fetched. */
export const SONG: string | undefined = Object.values(recorded)[0] ?? Object.values(own)[0];
const recordedThere = import.meta.glob<string>("./files/music-paddock.mp3", { eager: true, query: "?url", import: "default" });
const ownThere = import.meta.glob<string>("./files/site-music-paddock.mp3", { eager: true, query: "?url", import: "default" });
/** And of the one for the paddock, which takes over there and nowhere else. */
export const PADDOCK_SONG: string | undefined = Object.values(recordedThere)[0] ?? Object.values(ownThere)[0];
