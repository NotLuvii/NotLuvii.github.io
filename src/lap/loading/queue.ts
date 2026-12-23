import type { Part } from "./parts";

export type PartState = "waiting" | "loading" | "loaded" | "failed";

export type Queue = {
  /** The visitor's chapter changed: what still waits is re-ordered from there. */
  focus(chapter: number): void;
  /** `first`: 0–1 of the start chapter's bytes in; `done` and `total`: bytes, all parts. */
  progress(): { first: number; done: number; total: number };
  /** Every part seen in the start chapter has settled (loaded or failed). */
  readonly first: Promise<void>;
  /** Every part has settled. */
  readonly drained: Promise<void>;
  state(): Record<string, PartState>;
};

/** How far ahead of `chapter` a part is first seen: 0 when it's seen there, then 1, 2… round the lap. */
const ahead = (part: Part, chapter: number, chapters: number) =>
  Math.min(...part.chapters.map((c) => (((c - chapter) % chapters) + chapters) % chapters));

/** The parts in the order to load them from `chapter`: those seen there, then those first seen one chapter
    on, two on, and so round the lap. Ties keep their order. */
export function priority(parts: Part[], chapter: number, chapters = 7): Part[] {
  return parts
    .map((part, i) => ({ part, i, key: ahead(part, chapter, chapters) }))
    .sort((a, b) => a.key - b.key || a.i - b.i)
    .map((x) => x.part);
}

/** Loads parts a few at a time, the start chapter's first and then ahead in lap order, counting the bytes
    each load reports (capped at what the build measured) and a settled part's full size, loaded or not.
    A part that reports no bytes for `stallMs` keeps loading but gives up its slot, so downloads that hang
    never hold up the rest. */
export function createQueue(opts: {
  parts: Part[];
  start: number;
  concurrency?: number;
  stallMs?: number;
  load(part: Part, bytes: (n: number) => void): Promise<boolean>;
  /** Hears each part settle, once its state is set. */
  onSettle?(part: Part, state: PartState): void;
}): Queue {
  const concurrency = opts.concurrency ?? 2;
  const stallMs = opts.stallMs ?? 5000;
  const state: Record<string, PartState> = Object.fromEntries(opts.parts.map((p) => [p.id, "waiting" as PartState]));
  const counted = new Map<string, number>(opts.parts.map((p) => [p.id, 0]));
  const firstSet = opts.parts.filter((p) => p.chapters.includes(opts.start));
  let waiting = priority(opts.parts, opts.start);
  let active = 0;

  let firstDone!: () => void;
  let allDone!: () => void;
  const first = new Promise<void>((r) => (firstDone = r));
  const drained = new Promise<void>((r) => (allDone = r));
  const settled = (parts: Part[]) => parts.every((p) => state[p.id] === "loaded" || state[p.id] === "failed");
  const check = () => {
    if (settled(firstSet)) firstDone();
    if (settled(opts.parts)) allDone();
  };

  const run = (part: Part) => {
    state[part.id] = "loading";
    active++;
    let holding = true;
    const letGo = () => {
      if (holding) active--;
      holding = false;
    };
    let stall: ReturnType<typeof setTimeout>;
    const watch = () => {
      clearTimeout(stall);
      stall = setTimeout(() => {
        letGo();
        pump();
      }, stallMs);
    };
    watch();
    const report = (n: number) => {
      if (state[part.id] !== "loading" || !(n > 0)) return;
      counted.set(part.id, Math.min(part.bytes, (counted.get(part.id) ?? 0) + n));
      if (holding) watch();
    };
    let result: Promise<boolean>;
    try {
      result = opts.load(part, report);
    } catch (e) {
      result = Promise.reject(e);
    }
    result
      .then(
        (ok) => ok === true,
        () => false,
      )
      .then((ok) => {
        state[part.id] = ok ? "loaded" : "failed";
        counted.set(part.id, part.bytes);
        clearTimeout(stall);
        letGo();
        try {
          opts.onSettle?.(part, state[part.id]);
        } finally {
          check();
          pump();
        }
      });
  };
  const pump = () => {
    while (active < concurrency && waiting.length) run(waiting.shift() as Part);
  };

  check();
  pump();

  const sum = (parts: Part[], f: (p: Part) => number) => parts.reduce((s, p) => s + f(p), 0);
  return {
    first,
    drained,
    focus(chapter) {
      waiting = priority(waiting, chapter);
    },
    progress() {
      const firstTotal = sum(firstSet, (p) => p.bytes);
      const firstIn = sum(firstSet, (p) => counted.get(p.id) ?? 0);
      // A first set the build measured as empty counts by parts settled instead of bytes.
      const share = firstTotal > 0 ? firstIn / firstTotal : firstSet.length ? firstSet.filter((p) => settled([p])).length / firstSet.length : 1;
      return { first: share, done: sum(opts.parts, (p) => counted.get(p.id) ?? 0), total: sum(opts.parts, (p) => p.bytes) };
    },
    state: () => ({ ...state }),
  };
}
