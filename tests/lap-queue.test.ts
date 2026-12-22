import { afterEach, describe, expect, it, vi } from "vitest";
import type { Part } from "../src/lap/loading/parts";
import { createQueue, priority } from "../src/lap/loading/queue";

const p = (id: string, chapters: number[], bytes = 100): Part => ({ id: id as Part["id"], files: [`${id}.bin`], chapters, bytes });
const LAP = [p("a", [0, 6]), p("b", [1, 2]), p("c", [2]), p("d", [3]), p("e", [4]), p("f", [5]), p("g", [5]), p("s", [0, 1, 2, 3, 4, 5, 6]), p("pit", [4])];

/** A load the test settles by hand, reporting bytes as it likes. */
function harness() {
  const started: string[] = [];
  const pending = new Map<string, { resolve(ok: boolean): void; reject(e: unknown): void; bytes(n: number): void }>();
  const load = (part: Part, bytes: (n: number) => void) =>
    new Promise<boolean>((resolve, reject) => {
      started.push(part.id);
      pending.set(part.id, { resolve, reject, bytes });
    });
  const settle = async (id: string, ok = true) => {
    pending.get(id)!.resolve(ok);
    await Promise.resolve();
    await Promise.resolve();
  };
  return { started, pending, load, settle };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => void vi.useRealTimers());

describe("loading in lap order", () => {
  it("the start chapter's parts first, then ahead in lap order", () => {
    expect(priority(LAP, 0).map((x) => x.id)).toEqual(["a", "s", "b", "c", "d", "e", "pit", "f", "g"]);
    // From the paddock: its parts (and the surfaces, seen everywhere), the finish's gantry, then round again.
    expect(priority(LAP, 5).map((x) => x.id)).toEqual(["f", "g", "s", "a", "b", "c", "d", "e", "pit"]);
  });

  it("two at a time", async () => {
    const h = harness();
    createQueue({ parts: LAP, start: 0, load: h.load });
    expect(h.started).toEqual(["a", "s"]);
    await h.settle("a");
    await tick();
    expect(h.started).toEqual(["a", "s", "b"]);
  });

  it("focus re-orders what waits", async () => {
    const h = harness();
    const q = createQueue({ parts: LAP, start: 0, load: h.load });
    q.focus(3);
    await h.settle("a");
    await tick();
    expect(h.started[2]).toBe("d");
  });

  it("progress counts real bytes", async () => {
    const h = harness();
    const q = createQueue({ parts: [p("x", [0], 1000), p("y", [3], 500)], start: 0, concurrency: 1, load: h.load });
    h.pending.get("x")!.bytes(300);
    expect(q.progress().first).toBeCloseTo(0.3);
    h.pending.get("x")!.bytes(2000);
    expect(q.progress().first).toBe(1);
    expect(q.progress()).toMatchObject({ done: 1000, total: 1500 });
    await h.settle("x");
    expect(q.progress()).toMatchObject({ first: 1, done: 1000 });
  });

  it("a settled part counts its full size, though fewer bytes were reported", async () => {
    const h = harness();
    const q = createQueue({ parts: [p("x", [0], 1000)], start: 0, load: h.load });
    h.pending.get("x")!.bytes(100);
    await h.settle("x");
    expect(q.progress().first).toBe(1);
  });

  it("a failure settles", async () => {
    const h = harness();
    const q = createQueue({ parts: [p("x", [0]), p("y", [0])], start: 0, load: h.load });
    h.pending.get("x")!.reject(new Error("404"));
    await h.settle("y", false);
    await q.first;
    expect(q.state()).toEqual({ x: "failed", y: "failed" });
    expect(q.progress().first).toBe(1);
  });

  it("first resolves before the rest", async () => {
    const h = harness();
    const q = createQueue({ parts: [p("x", [0]), p("later", [3])], start: 0, concurrency: 1, load: h.load });
    let first = false;
    void q.first.then(() => (first = true));
    await h.settle("x");
    await tick();
    expect(first).toBe(true);
    expect(q.state().later).toBe("loading");
    let drained = false;
    void q.drained.then(() => (drained = true));
    await tick();
    expect(drained).toBe(false);
    await h.settle("later");
    await tick();
    expect(drained).toBe(true);
  });

  it("a start chapter with nothing to load is ready at once", async () => {
    const h = harness();
    const q = createQueue({ parts: [p("later", [3])], start: 0, load: h.load });
    await q.first;
    expect(q.progress().first).toBe(1);
  });

  it("tells each part's settling after its state is set, failures included", async () => {
    const h = harness();
    const heard: string[] = [];
    const q = createQueue({
      parts: [p("x", [0]), p("y", [0])],
      start: 0,
      load: h.load,
      onSettle: (part, state) => heard.push(`${part.id}:${state}:${q.state()[part.id]}`),
    });
    await h.settle("x");
    h.pending.get("y")!.reject(new Error("404"));
    await q.drained;
    expect(heard).toEqual(["x:loaded:loaded", "y:failed:failed"]);
  });

  it("a part with no bytes for a while gives up its slot, so hung downloads never hold up the rest", async () => {
    vi.useFakeTimers();
    const h = harness();
    const q = createQueue({ parts: [p("x", [0]), p("y", [0]), p("z", [1]), p("w", [2])], start: 0, stallMs: 5000, load: h.load });
    await vi.advanceTimersByTimeAsync(4000);
    // y is slow but alive: its bytes keep its slot. x has hung.
    h.pending.get("y")!.bytes(10);
    await vi.advanceTimersByTimeAsync(4000);
    expect(h.started).toEqual(["x", "y", "z"]);
    // x answers after all: it still counts, and gives no second slot away.
    await h.settle("x");
    await vi.advanceTimersByTimeAsync(0);
    expect(q.state()).toMatchObject({ x: "loaded", y: "loading", z: "loading", w: "waiting" });
    await h.settle("z");
    await vi.advanceTimersByTimeAsync(0);
    expect(h.started).toEqual(["x", "y", "z", "w"]);
  });
});
