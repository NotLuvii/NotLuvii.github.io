import { describe, expect, it } from "vitest";
import { leavePlace, takePlace } from "../src/lap/sound/carry";

const storage = () => {
  const store = new Map<string, string>();
  return { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
};

describe("the song from one page to the next", () => {
  it("goes on where it would be by now, as if it had never stopped", () => {
    const s = storage();
    leavePlace(s, { lap: 61.5, paddock: 12 }, 1_000_000);
    expect(takePlace(s, 1_000_700)).toEqual({ songs: { lap: 62.2, paddock: 12.7 }, straight: true });
  });
  it("after a while away it goes on from where it was left, and doesn't start by itself", () => {
    const s = storage();
    leavePlace(s, { lap: 61.5 }, 1_000_000);
    expect(takePlace(s, 1_000_000 + 60_000)).toEqual({ songs: { lap: 61.5 }, straight: false });
  });
  it("a page without the paddock's song keeps its place for the lap", () => {
    const s = storage();
    leavePlace(s, { lap: 10, paddock: 40 }, 0);
    leavePlace(s, { lap: 95 }, 30_000);
    expect(takePlace(s, 60_000).songs).toEqual({ lap: 95, paddock: 40 });
  });
  it("sound that was off leaves nothing to go on by itself", () => {
    const s = storage();
    leavePlace(s, { lap: 10 }, 0, false);
    expect(takePlace(s, 500)).toEqual({ songs: { lap: 10 }, straight: false });
  });
  it("a first visit, blocked storage or a stray value: from the start, and no trouble", () => {
    expect(takePlace(storage(), 0)).toEqual({ songs: {}, straight: false });
    expect(takePlace(null, 0)).toEqual({ songs: {}, straight: false });
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(() => leavePlace(blocked, { lap: 1 }, 0)).not.toThrow();
    expect(takePlace(blocked, 0)).toEqual({ songs: {}, straight: false });
    const s = storage();
    for (const bad of ["x", "null", '{"at":"y","songs":{"lap":-3,"paddock":"z"}}', "[]"]) {
      s.setItem("lap-song", bad);
      expect(takePlace(s, 0), bad).toEqual({ songs: {}, straight: false });
    }
  });
});
