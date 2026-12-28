import { describe, expect, it } from "vitest";
import { createWatchdog } from "../src/lap/watchdog";

type Dog = ReturnType<typeof createWatchdog>;
const feed = (dog: Dog, n: number, ms: number, refreshMs?: number) => Array.from({ length: n }, () => dog.sample(ms, refreshMs));
const keeps = (n: number) => Array(n).fill("keep");

describe("the watchdog", () => {
  it("a steady 60 fps keeps the tier", () => {
    const dog = createWatchdog("high");
    expect(feed(dog, 200, 16.7)).toEqual(keeps(200));
    expect(dog.tier).toBe("high");
  });

  it("sustained slow frames drop one tier at a time", () => {
    const dog = createWatchdog("high");
    expect(feed(dog, 60, 30)).toEqual([...keeps(59), { drop: "med" }]);
    expect(dog.tier).toBe("med");
    expect(feed(dog, 60, 30)).toEqual([...keeps(59), { drop: "lean" }]);
    expect(feed(dog, 60, 30)).toEqual([...keeps(59), { drop: "low" }]);
    expect(dog.tier).toBe("low");
  });

  it("a device that just misses 60 fps draws fewer pixels, and keeps every effect from there", () => {
    // Every third refresh of a 144 Hz screen, as the built-in chip of a laptop did: 48 a second.
    const dog = createWatchdog("med");
    expect(feed(dog, 60, 20.8, 1000 / 144).at(-1)).toEqual({ drop: "lean" });
    expect(feed(dog, 300, 20.8, 1000 / 144)).toEqual(keeps(300));
  });

  it("a 50 Hz screen drawn at every refresh isn't slow", () => {
    expect(feed(createWatchdog("med"), 200, 20, 20)).toEqual(keeps(200));
  });

  it("the low tier holding 30 fps is fine", () => {
    expect(feed(createWatchdog("low"), 120, 33.4)).toEqual(keeps(120));
  });

  it("the low tier failing 30 fps draws fewer pixels first, then offers the basic page once", () => {
    const dog = createWatchdog("low");
    expect(feed(dog, 60, 50)).toEqual([...keeps(59), { drop: "min" }]);
    expect(feed(dog, 60, 50)).toEqual([...keeps(59), "offer"]);
    expect(feed(dog, 200, 50)).toEqual(keeps(200));
    expect(dog.tier).toBe("min");
  });

  it("the low tier's 30 fps cap falls on the screen's refreshes, which isn't slowness", () => {
    // 75 and 100 Hz: two or three refreshes are under the cap, so frames come 40 ms apart at best.
    for (const refresh of [1000 / 75, 1000 / 100, 1000 / 144]) {
      const best = Math.ceil((1000 / 30 - 1) / refresh) * refresh;
      expect(feed(createWatchdog("low"), 120, best, refresh), `${Math.round(1000 / refresh)} Hz`).toEqual(keeps(120));
      expect(feed(createWatchdog("min"), 60, 55, refresh).at(-1)).toBe("offer");
    }
    // A refresh misread on a busy page never hides a slow device.
    expect(feed(createWatchdog("min"), 60, 50, 50).at(-1)).toBe("offer");
  });

  it("a hitch is not a slow device", () => {
    const dog = createWatchdog("high");
    expect([...feed(dog, 59, 16.7), dog.sample(240)]).toEqual(keeps(60));
  });

  it("a pause is not a frame", () => {
    const dog = createWatchdog("high");
    expect([...feed(dog, 59, 30), ...feed(dog, 100, 3000)]).toEqual(keeps(159));
    expect(dog.sample(30)).toEqual({ drop: "med" });
  });

  it("a device that draws only two or three frames a second gets the lighter tier too, and soon", () => {
    const dog = createWatchdog("med");
    const said = feed(dog, 20, 400);
    expect(said).toContainEqual({ drop: "lean" });
    expect(said.findIndex((v) => v !== "keep") * 400).toBeLessThanOrEqual(5000);
  });

  it("one long hitch among quick frames doesn't cut the look short", () => {
    const dog = createWatchdog("high");
    expect([...feed(dog, 11, 16.7), ...feed(dog, 2, 1900), ...feed(dog, 100, 16.7)]).toEqual(keeps(113));
  });
});
