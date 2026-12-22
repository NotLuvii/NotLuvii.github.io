import { more, type Project } from "../content";

const F1 = "F1 Driver Performance Indicator";

/** The pit lane's projects in the order the lap shows them: the F1 simulator first, on the big screen, then
    the rest as src/content.ts lists them. */
export const PROJECTS: Project[] = [...more.filter((p) => p.title === F1), ...more.filter((p) => p.title !== F1)];

/** Which project the pit lane is at, `local` of the way through it, of `count`. */
export const projectAt = (local: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(local * count)));
