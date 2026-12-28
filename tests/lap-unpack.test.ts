import { describe, expect, it } from "vitest";
import { createStore } from "../src/lap/set/unpack";

/* The recordings' files, as the worker keeps them. */

const settle = () => new Promise((r) => setTimeout(r, 5));
/** Files that come when the test says so. */
function net() {
  const asked: { url: string; signal: AbortSignal; come(file?: Blob): void }[] = [];
  const store = createStore((url, signal) => new Promise((ok, no) => {
    signal.addEventListener("abort", () => no(new Error("stopped")));
    asked.push({ url, signal, come: (f) => (f ? ok(f) : no(new Error("404"))) });
  }));
  return { asked, store };
}
const file = new Blob(["x"]);

describe("the recordings' store", () => {
  it("fetches a few at a time, in the order asked, and says which came", async () => {
    const { asked, store } = net();
    const got: [number, boolean][] = [];
    store.load(1, [[0, "a"], [9, "b"], [4, "c"], [2, "d"], [6, "e"], [7, "f"], [8, "g"]], (i, ok) => got.push([i, ok]));
    expect(asked.map((a) => a.url)).toEqual(["a", "b", "c", "d", "e", "f"]);
    asked[1].come(file);
    asked[0].come();
    await settle();
    expect(got).toEqual(expect.arrayContaining([[9, true], [0, false]]));
    expect(asked.map((a) => a.url)).toEqual(["a", "b", "c", "d", "e", "f", "g"]);
    expect(await store.file(1, 9)).toBe(file);
    await expect(store.file(1, 0)).rejects.toThrow();
  });

  it("stops what is let go, and says nothing more of it", async () => {
    const { asked, store } = net();
    const got: number[] = [];
    store.load(1, [[0, "a"], [1, "b"]], (i) => got.push(i));
    store.drop(1);
    expect(asked.every((a) => a.signal.aborted)).toBe(true);
    await settle();
    expect(got).toEqual([]);
    await expect(store.file(1, 0)).rejects.toThrow();
  });

  it("gives a file that is still on its way once it is there", async () => {
    const { asked, store } = net();
    store.load(1, [[0, "a"]], () => {});
    const f = store.file(1, 0);
    asked[0].come(file);
    expect(await f).toBe(file);
  });
});
