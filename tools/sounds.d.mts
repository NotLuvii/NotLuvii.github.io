export type Spec = { channels: number; kbps: number; rms?: number; peak?: number; trim?: boolean };
export const SPECS: Record<string, Spec>;
export function plan(files: string[], licences: string): { make: { name: string; file: string; said: string }[]; unlicensed: string[]; unknown: string[] };
export function apart(a: string, b: string): boolean;
export function level(channels: Float32Array[], spec: Pick<Spec, "rms" | "peak" | "trim">): Float32Array[];
export function mp3(channels: Float32Array[], kbps: number): Buffer;
