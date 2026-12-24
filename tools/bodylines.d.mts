export type Body = { top(x: number, z: number): number; side(y: number, z: number): number };
/** The car's painted body, to be measured: its highest point at (x, z), and how far out it stands at (y, z). */
export function readBody(file: string): Promise<Body>;
/** The lines along it, front to back, in metres. */
export function trace(body: Body): Record<string, [number, number, number][]>;
