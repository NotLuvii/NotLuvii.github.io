import { describe, expect, it } from "vitest";
import { hashId, parseFlags, startId } from "../src/lap/flags";
import { TIERS, chooseTier, isLight, keepTier, keptTier, pixelRatio } from "../src/lap/tier";

const none = parseFlags("");

describe("URL flags", () => {
  it("reads every flag", () => {
    expect(parseFlags("?q=low&clean&s=12&chapter=paddock&force3d")).toEqual({ q: "low", clean: true, perf: false, s: 12, chapter: "paddock", force3d: true, still: false });
    expect(parseFlags("?perf").perf).toBe(true);
  });

  it("ignores values it doesn't know", () => {
    const f = parseFlags("?q=ultra&chapter=nope&s=x");
    expect(f).not.toHaveProperty("q");
    expect(f).not.toHaveProperty("chapter");
    expect(f).not.toHaveProperty("s");
  });

  it("reads ?fx as a list of known passes, or none", () => {
    expect(parseFlags("?fx=tone,bloom,nope").fx).toEqual(["tone", "bloom"]);
    expect(parseFlags("?fx=none").fx).toBe("none");
    expect(parseFlags("").fx).toBeUndefined();
  });

  it("reads ?grade=none, which leaves every chapter ungraded", () => {
    expect(parseFlags("?grade=none").grade).toBe("none");
    expect(parseFlags("?grade=warm").grade).toBeUndefined();
    expect(parseFlags("").grade).toBeUndefined();
  });

  it("has every switch off with no flags", () => {
    expect(none).toEqual({ clean: false, perf: false, force3d: false, still: false });
  });
});

describe("quality tiers", () => {
  it("gives phones the low tier", () => {
    expect(chooseTier(none, { coarse: true, minDim: 412 })).toBe("low");
  });

  it("gives desktops the medium tier", () => {
    expect(chooseTier(none, { coarse: false, minDim: 900 })).toBe("med");
  });

  it("lets ?q choose, whatever the device", () => {
    expect(chooseTier({ ...none, q: "high" }, { coarse: true, minDim: 412 })).toBe("high");
    expect(chooseTier({ ...none, q: "low" }, { coarse: false, minDim: 1200 })).toBe("low");
  });

  it("caps the pixel ratio per tier as the spec sets", () => {
    expect(TIERS).toMatchObject({
      min: { maxDpr: 1, renderScale: 0.75, msaa: false },
      low: { maxDpr: 1.5, renderScale: 1, msaa: true },
      med: { maxDpr: 1.5, renderScale: 1, msaa: true },
      high: { maxDpr: 2, renderScale: 1, msaa: true },
    });
  });

  it("never starts a device on the tier that is only stepped down to", () => {
    for (const env of [{ coarse: true, minDim: 320 }, { coarse: false, minDim: 320 }, { coarse: true, minDim: 1400 }]) expect(chooseTier(none, env)).not.toBe("min");
    expect(chooseTier({ ...none, q: "min" }, { coarse: false, minDim: 900 })).toBe("min");
    expect([isLight("min"), isLight("low"), isLight("lean"), isLight("med"), isLight("high")]).toEqual([true, true, false, false, false]);
  });

  it("never draws more pixels than a laptop's built-in graphics can, however large and sharp the screen", () => {
    const drawn = (tier: keyof typeof TIERS, dpr: number, w: number, h: number) => w * h * pixelRatio(tier, dpr, w, h) ** 2;
    // 2560 × 1600 at 150 %, a 4K screen, and an ultrawide one.
    for (const [dpr, w, h] of [[1.5, 1707, 1067], [2, 1920, 1080], [1, 3840, 2160], [1, 3440, 1440]]) {
      expect(drawn("med", dpr, w, h)).toBeLessThanOrEqual(1920 * 1200 + 1);
      expect(drawn("lean", dpr, w, h)).toBeLessThanOrEqual(1440 * 900 + 1);
      expect(drawn("low", dpr, w, h)).toBeLessThanOrEqual(1440 * 900 + 1);
    }
    // Where there are fewer, they are all drawn: a common desktop window, and a phone.
    expect(pixelRatio("med", 1, 1440, 900)).toBe(1);
    expect(pixelRatio("med", 1, 1920, 1080)).toBe(1);
    expect(pixelRatio("low", 2.625, 412, 915)).toBe(1.5);
    expect(pixelRatio("min", 2.625, 412, 915)).toBe(0.75);
    expect(pixelRatio("high", 1.5, 1707, 1067)).toBe(1.5);
  });

  it("a page opened after the quality was lowered starts there, not at the top again", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const [desktop, phone] = [{ coarse: false, minDim: 900 }, { coarse: true, minDim: 412 }];
    expect(keptTier(storage)).toBeUndefined();
    keepTier(storage, "lean");
    expect(chooseTier(none, desktop, keptTier(storage))).toBe("lean");
    // It never raises one, and a flag still decides.
    expect(chooseTier(none, phone, "lean")).toBe("low");
    expect(chooseTier(none, phone, "min")).toBe("min");
    expect(chooseTier({ ...none, q: "med" }, desktop, "min")).toBe("med");
    expect(chooseTier({ ...none, force3d: true }, desktop, "min")).toBe("med");
    // Blocked storage, or a stray value, changes nothing.
    keepTier(null, "low");
    expect(keptTier(null)).toBeUndefined();
    store.set("lap-tier", "ultra");
    expect(keptTier(storage)).toBeUndefined();
  });
});

describe("the address's #hash", () => {
  it("names the element to start at, decoded", () => {
    expect(hashId("#vehicle-counter")).toBe("vehicle-counter");
    expect(hashId("#caf%C3%A9")).toBe("café");
    expect(hashId("")).toBe("");
    expect(hashId("#")).toBe("");
  });

  it("keeps a malformed one as it is, instead of throwing", () => {
    expect(hashId("#50%")).toBe("50%");
    expect(hashId("#%E0%A4%A")).toBe("%E0%A4%A");
  });
});

describe("old addresses", () => {
  it("maps old ids to where they are on the lap", () => {
    expect(startId("#work")).toBe("f1-simulator");
    expect(startId("#more")).toBe("pit-lane");
    expect(startId("#top")).toBe("grid");
    expect(startId("#try")).toBe("scam-detection");
    expect(startId("#pit-lane")).toBe("pit-lane");
    expect(startId("")).toBe("");
    expect(startId("#50%")).toBe("50%");
  });
});

describe("?pages=css", () => {
  it("keeps the words' pages out of the picture, for comparing the two", () => {
    expect(parseFlags("?pages=css").pages).toBe("css");
    for (const other of ["", "?pages", "?pages=x"]) expect(parseFlags(other).pages, other).toBeUndefined();
  });
});

describe("?watchdog", () => {
  it("turns the watchdog on where it would be off, or has it take every frame as that slow", () => {
    expect(parseFlags("?watchdog").watchdog).toBe(true);
    expect(parseFlags("?watchdog=40").watchdog).toBe(40);
    for (const odd of ["x", "0", "-5", "Infinity"]) expect(parseFlags(`?watchdog=${odd}`).watchdog, odd).toBe(true);
    expect(parseFlags("").watchdog).toBeUndefined();
  });
});
