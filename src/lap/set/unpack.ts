import type { View } from "../../sequence";

/** A frame as fetched; the part of it to show, in the recording's own pixels (`frame`: its size in those); and how large. */
export type Job = { file: Blob; view: View; frame: [number, number]; size: [number, number] };

/** The part of the frame, at its size. Run by the worker; by the page only where there can be none. */
export async function cut({ file, view, frame, size }: Job): Promise<ImageBitmap> {
  const whole = await createImageBitmap(file);
  const [kx, ky] = [whole.width / frame[0], whole.height / frame[1]];
  const px = (v: number) => Math.max(1, Math.round(v));
  const part = await createImageBitmap(whole, Math.round(view[0] * kx), Math.round(view[1] * ky), px(view[2] * kx), px(view[3] * ky), { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: "medium" });
  whole.close();
  return part;
}

export type Unpacker = { unpack(job: Job): Promise<ImageBitmap>; dispose(): void };
export function createUnpacker(): Unpacker {
  let worker: Worker | undefined;
  const waiting = new Map<number, { job: Job; ok(p: ImageBitmap): void; no(e: Error): void }>();
  let last = 0;
  /** Without a worker the page does it itself, those that wait first. */
  const alone = () => {
    worker = undefined;
    for (const w of waiting.values()) cut(w.job).then(w.ok, w.no);
    waiting.clear();
  };
  try {
    worker = new Worker(new URL("./unpack.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; picture?: ImageBitmap }>) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.picture) w?.ok(data.picture);
      else w?.no(new Error("a frame of a recording didn't open"));
    };
    worker.onerror = alone;
  } catch {
    // No worker here.
  }
  return {
    unpack: (job) =>
      worker
        ? new Promise((ok, no) => {
            const id = ++last;
            waiting.set(id, { job, ok, no });
            worker!.postMessage({ id, ...job });
          })
        : cut(job),
    dispose: () => worker?.terminate(),
  };
}
