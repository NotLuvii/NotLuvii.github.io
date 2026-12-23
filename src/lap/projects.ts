/** Which project the pit lane is at, `local` of the way through it, of `count`. */
export const projectAt = (local: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(local * count)));
