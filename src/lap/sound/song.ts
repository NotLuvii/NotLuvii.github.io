/** The address of Luvneet's song, if it is there. By itself, as the page needs it the moment sound is chosen, before
    the sound's own code has come (iOS): only the address, nothing is fetched. */
export const SONG: string | undefined = Object.values(import.meta.glob<string>("./files/music.mp3", { eager: true, query: "?url", import: "default" }))[0];
