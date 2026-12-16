export type Region = { left: number; top: number; width: number; height: number };
export type Pick = { id: string; slot: number; hide?: Region[] };
export declare const HOARDINGS: number;
export declare const WALLS: number;
export declare const SIZE: { hoarding: [number, number]; wall: [number, number] };
export declare const PICKS: Pick[];
export declare function parseAssetMap(text: string): Map<string, string>;
export declare function hide(png: Buffer, regions: Region[]): Promise<Buffer>;
