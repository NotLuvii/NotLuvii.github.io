import { nearest } from "../sequence";

/* A recording's frames, unpacked. As fetched they are small files; unpacked, a frame is megabytes, and the unpacking
   takes longer than a frame of the lap. So only the ones about to be seen are, somewhere else (set/unpack.ts), and
   the page never waits for one: until it is there, the one before stays on show. Pure. */

export type Picture = { close(): void };

/** At most this many at once, and this many frames either side of the reader kept unpacked. */
const [JOBS, NEAR] = [2, 2];

export type Reel<P extends Picture> = {
  /** The reader is at frame `want`, and the frames marked `ready` have been fetched: gives the one to show, when it is
      another than the one on show. */
  want(want: number, ready: ArrayLike<unknown>): { frame: number; picture: P } | undefined;
  /** Lets go of all but the one on show. */
  clear(): void;
};

export function createReel<P extends Picture>(unpack: (frame: number) => Promise<P>): Reel<P> {
  const held = new Map<number, P>();
  let busy = new Set<number>();
  const failed = new Set<number>();
  let shown: { frame: number; picture: P } | undefined;
  let last = 0;
  let way = 1;
  let generation = 0;

  function ask(frame: number) {
    if (busy.size >= JOBS || busy.has(frame) || held.has(frame) || failed.has(frame) || shown?.frame === frame) return;
    const mine = generation;
    const jobs = busy;
    jobs.add(frame);
    unpack(frame).then(
      (p) => {
        jobs.delete(frame);
        if (mine === generation) held.set(frame, p);
        else p.close();
      },
      () => {
        jobs.delete(frame);
        failed.add(frame);
      },
    );
  }

  return {
    want(want, ready) {
      if (want !== last) way = Math.sign(want - last);
      last = want;
      const frame = nearest(ready, want);
      if (frame < 0) return;
      ask(frame);
      if (ready[frame + way]) ask(frame + way);
      let best: number | undefined;
      const far = (f: number) => Math.abs(f - want);
      for (const f of held.keys()) if ((best === undefined || far(f) < far(best)) && (!shown || far(f) < far(shown.frame))) best = f;
      const out = best === undefined ? undefined : { frame: best, picture: held.get(best)! };
      if (out) {
        held.delete(out.frame);
        shown?.picture.close();
        shown = out;
      }
      for (const [f, p] of held)
        if (far(f) > NEAR) {
          held.delete(f);
          p.close();
        }
      return out;
    },
    clear() {
      generation++;
      busy = new Set();
      failed.clear();
      for (const p of held.values()) p.close();
      held.clear();
    },
  };
}
