/* The addresses of Luvneet's songs. */

/** The address of the lap's song, if it is there. By itself, as the page needs it the moment sound is chosen, before
    the sound's own code has come (iOS): only the address, nothing is fetched. */
export const SONG: string | undefined = Object.values(import.meta.glob<string>("./files/music.mp3", { eager: true, query: "?url", import: "default" }))[0];
/** And of the one for the paddock, which takes over from it there and nowhere else. */
export const PADDOCK_SONG: string | undefined = Object.values(import.meta.glob<string>("./files/music-paddock.mp3", { eager: true, query: "?url", import: "default" }))[0];
