import type { View } from "../../sequence";

/* The recordings' files, fetched, kept and unpacked away from the page, so that neither waits for the page to have
   time, nor it for them. The worker (unpack.worker.ts) and, where there can be none, the page itself run the same store. */

/** The part of a frame to show, in the recording's own pixels (`frame`: its size in those); and how large. */
export type Job = { view: View; frame: [number, number]; size: [number, number] };
type Frames = [index: number, url: string][];
type Got = (index: number, ok: boolean) => void;

/** Files fetched at once per recording. */
const CONCURRENCY = 6;
const get = (url: string, signal: AbortSignal) => fetch(url, { signal }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${url}: ${r.status}`))));

export function createStore(fetcher = get) {
  const sets = new Map<number, { stop: AbortController; files: Map<number, Promise<Blob>> }>();
  return {
    /** Fetches a recording's frames, in this order, known from now on as `key`. */
    load(key: number, frames: Frames, got: Got) {
      const set = { stop: new AbortController(), files: new Map<number, Promise<Blob>>() };
      sets.set(key, set);
      const queue = [...frames];
      const next = (): void => {
        const f = queue.shift();
        if (!f || set.stop.signal.aborted) return;
        const file = fetcher(f[1], set.stop.signal);
        set.files.set(f[0], file);
        const done = (ok: boolean) => {
          if (set.stop.signal.aborted) return;
          got(f[0], ok);
          next();
        };
        file.then(() => done(true), () => done(false));
      };
      for (let k = 0; k < CONCURRENCY; k++) next();
    },
    /** Lets a recording go. */
    drop(key: number) {
      sets.get(key)?.stop.abort();
      sets.delete(key);
    },
    file: (key: number, index: number): Promise<Blob> => sets.get(key)?.files.get(index) ?? Promise.reject(new Error("a frame that isn't kept")),
  };
}

/** The part of the frame, at its size. */
export async function cut(file: Blob, { view, frame, size }: Job): Promise<ImageBitmap> {
  const whole = await createImageBitmap(file);
  const [kx, ky] = [whole.width / frame[0], whole.height / frame[1]];
  const px = (v: number) => Math.max(1, Math.round(v));
  const part = await createImageBitmap(whole, Math.round(view[0] * kx), Math.round(view[1] * ky), px(view[2] * kx), px(view[3] * ky), { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: "medium" });
  whole.close();
  return part;
}

export type Ask = { load: number; frames: Frames } | { drop: number } | { cut: number; key: number; index: number; job: Job };
export type Answer = { key: number; index: number; ok: boolean } | { cut: number; picture?: ImageBitmap };

export type Unpacker = {
  /** Fetches a recording's frames, and says as each comes. Gives its key. */
  load(frames: Frames, got: Got): number;
  drop(key: number): void;
  unpack(key: number, index: number, job: Job): Promise<ImageBitmap>;
  dispose(): void;
};
export function createUnpacker(): Unpacker {
  let worker: Worker | undefined;
  let store: ReturnType<typeof createStore> | undefined;
  const loads = new Map<number, { frames: Frames; got: Got }>();
  const cuts = new Map<number, { key: number; index: number; job: Job; ok(p: ImageBitmap): void; no(e: unknown): void }>();
  let last = 0;
  const here = (key: number, index: number, job: Job) => store!.file(key, index).then((f) => cut(f, job));
  /** Without a worker the page does it itself, what was asked already first. */
  const alone = () => {
    worker?.terminate();
    worker = undefined;
    store = createStore();
    for (const [key, l] of loads) store.load(key, l.frames, l.got);
    for (const c of cuts.values()) here(c.key, c.index, c.job).then(c.ok, c.no);
    cuts.clear();
  };
  const ask = (a: Ask) => worker!.postMessage(a);
  try {
    worker = new Worker(new URL("./unpack.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (!("cut" in data)) return loads.get(data.key)?.got(data.index, data.ok);
      const c = cuts.get(data.cut);
      cuts.delete(data.cut);
      if (!c) data.picture?.close();
      else if (data.picture) c.ok(data.picture);
      else c.no(new Error("a frame of a recording didn't open"));
    };
    worker.onerror = alone;
  } catch {
    alone();
  }
  return {
    load(frames, got) {
      const key = ++last;
      loads.set(key, { frames, got });
      if (worker) ask({ load: key, frames });
      else store!.load(key, frames, got);
      return key;
    },
    drop(key) {
      loads.delete(key);
      if (worker) ask({ drop: key });
      else store!.drop(key);
    },
    unpack: (key, index, job) =>
      worker
        ? new Promise((ok, no) => {
            const id = ++last;
            cuts.set(id, { key, index, job, ok, no });
            ask({ cut: id, key, index, job });
          })
        : here(key, index, job),
    dispose: () => worker?.terminate(),
  };
}
