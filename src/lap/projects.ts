import { pit } from "../content";
import { beatAt } from "./chapters";

/** Which project the pit lane is at, `local` of the way through it: each has two panels, its name and what it does. */
export const projectAt = (local: number) => Math.max(0, pit.filter((_, k) => local >= beatAt("pit-lane", 2 * k)).length - 1);
