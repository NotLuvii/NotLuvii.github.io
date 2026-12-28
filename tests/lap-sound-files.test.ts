import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { globalT, type StopId } from "../src/lap/chapters";
import { WARP } from "../src/lap/look/warp";
import { ambienceAt, among, engineAt, engineCutoff, seamless } from "../src/lap/sound/engine-mix";
import { LEVELS, SITE_SOUNDS, SOUNDS, soundName, sampleFor } from "../src/lap/sound/files";
import { paddockCutoff, SONG_TOP, songCutoffAt } from "../src/lap/sound/mix";

describe("the song", () => {
  it("is muffled the whole lap, however fast the scroll, and at the finish too", () => {
    for (let k = 0; k <= 1000; k++)
      for (const v of [0, WARP.fullSpeed / 3, WARP.fullSpeed, 20 * WARP.fullSpeed]) {
        const hz = songCutoffAt(k / 1000, v);
        expect(hz).toBeLessThanOrEqual(SONG_TOP);
        expect(hz).toBeGreaterThan(300);
      }
    expect(SONG_TOP).toBeLessThanOrEqual(1500);
  });

  it("the paddock's is behind a wall too, but near enough for its tune to come through", () => {
    for (let k = 0; k <= 1000; k++)
      for (const v of [0, WARP.fullSpeed, 20 * WARP.fullSpeed]) expect(paddockCutoff(songCutoffAt(k / 1000, v))).toBeLessThanOrEqual(900);
    expect(paddockCutoff(SONG_TOP)).toBeGreaterThanOrEqual(700);
  });

  it("the site's own for the paddock is let out into the open: its air is above any wall's filter", () => {
    for (const hz of [300, SONG_TOP]) expect(paddockCutoff(hz, false)).toBeGreaterThanOrEqual(4000);
  });

  it("each chapter muffles it its own way", () => {
    const at = (id: StopId) => songCutoffAt(globalT(lap.stops.findIndex((s) => s.id === id), 0.5), 0);
    expect(at("vehicle-counter")).toBeLessThan(at("lap-delta"));
    expect(at("lap-delta")).toBeLessThan(at("contact"));
  });
});

describe("the V10 under the lap", () => {
  it("ticks over quietly at rest, and is loudest and highest flat out", () => {
    const rest = engineAt(0);
    expect(rest.low).toBe(0);
    expect(rest.high).toBe(0);
    expect(rest.idle).toBeGreaterThan(0);
    const flat = engineAt(1);
    expect(flat.idle).toBe(0);
    expect(flat.high).toBeGreaterThan(3 * rest.idle);
  });

  it("goes from loop to loop without a gap or a jump, its pitch only rising", () => {
    let was = engineAt(0);
    for (let k = 1; k <= 200; k++) {
      const now = engineAt(k / 200);
      const loud = Math.hypot(now.idle, now.low, now.high);
      expect(loud, `${k / 200}`).toBeGreaterThan(0.9 * engineAt(0).idle);
      for (const loop of ["idle", "low", "high"] as const) expect(Math.abs(now[loop] - was[loop]), `${loop} at ${k / 200}`).toBeLessThan(0.03);
      expect(now.rate).toBeGreaterThanOrEqual(was.rate);
      was = now;
    }
    expect(engineAt(7)).toEqual(engineAt(1));
  });
});

describe("the V10 through a wall", () => {
  it("is muffled at any revs, more at rest than flat out, and never clearer than the song", () => {
    let was = 0;
    for (let r = 0; r <= 1.0001; r += 0.05) {
      const hz = engineCutoff(r);
      expect(hz).toBeGreaterThan(was);
      expect(hz).toBeLessThanOrEqual(1000);
      was = hz;
    }
    // Its note is still there: the V10's firing is near 330 Hz at rest and 770 Hz flat out.
    expect(engineCutoff(0)).toBeGreaterThan(330);
    expect(engineCutoff(1)).toBeGreaterThan(770);
    expect(engineCutoff(1)).toBeLessThan(SONG_TOP);
    expect(engineCutoff(-3)).toBe(engineCutoff(0));
    expect(engineCutoff(7)).toBe(engineCutoff(1));
  });
});

describe("a V10 with a loop missing", () => {
  it("gives its share to the nearest one there", () => {
    const m = engineAt(0.5);
    expect(among(m, { idle: true, low: true, high: true })).toEqual(m);
    const two = among(m, { idle: true, low: false, high: true });
    expect(two.low).toBe(0);
    expect(two.high).toBeCloseTo(Math.hypot(m.low, m.high), 9);
    expect(among(m, { idle: false, low: false, high: false })).toEqual({ idle: 0, low: 0, high: 0, rate: m.rate });
  });
});

describe("the garage behind the pit lane and the paddock", () => {
  it("is heard there and nowhere else", () => {
    const at = (id: StopId) => ambienceAt(globalT(lap.stops.findIndex((s) => s.id === id), 0.5));
    expect(at("pit-lane")).toBe(1);
    expect(at("paddock")).toBe(1);
    for (const id of ["grid", "f1-simulator", "lap-delta", "vehicle-counter", "contact"] as StopId[]) expect(at(id), id).toBe(0);
  });
});

describe("a loop cut from a recording", () => {
  it("ends as it begins, so it goes round without a click", () => {
    const rate = 1000;
    // A tone that is nowhere near where it began when the recording stops.
    const tone = Float32Array.from({ length: 3210 }, (_, i) => Math.sin(i * 0.0137));
    const loop = seamless(tone, 0.3 * rate);
    expect(loop.length).toBe(3210 - 300);
    const step = Math.max(...Array.from(tone.subarray(1), (x, i) => Math.abs(x - tone[i])));
    expect(Math.abs(loop[0] - loop[loop.length - 1])).toBeLessThan(3 * step);
    expect(Math.max(...loop)).toBeLessThan(1.5);
  });
  it("leaves a recording too short to fold as it is", () => {
    expect(seamless(new Float32Array(100), 60).length).toBe(100);
  });
});

describe("the files", () => {
  it("are known by the names in the folder's note", () => {
    expect([...SOUNDS]).toEqual(["music", "music-paddock", "v10-idle", "v10-low", "v10-high", "v10-launch", "car-drop", "wheel-gun", "air-jack", "garage", "pass-by"]);
    expect(soundName("./files/v10-low.mp3")).toBe("v10-low");
    expect(soundName("./files/site-sector.mp3")).toBe("site-sector");
    expect(soundName("./files/site-music-paddock.mp3")).toBe("site-music-paddock");
    expect(soundName("./files/holiday.mp3")).toBeUndefined();
  });

  it("a recording plays in place of the site's own sound, where it is there", () => {
    const all = () => true;
    expect(sampleFor("launch", 0, all)).toBe("v10-launch");
    expect(sampleFor("drop", 0, all)).toBe("car-drop");
    expect(sampleFor("garage", 0, all)).toBe("air-jack");
    expect(sampleFor("garage", 1, all)).toBe("wheel-gun");
    expect(sampleFor("finish", 0, all)).toBe("pass-by");
  });

  it("every moment has a file of the site's own", () => {
    const none = (n: string) => n.startsWith("site-");
    for (const cue of ["sector", "verdict", "garage", "finish", "light", "launch", "drop"] as const) {
      const name = sampleFor(cue, 0, none);
      expect(SITE_SOUNDS, cue).toContain(name);
      expect(LEVELS[name!], cue).toBeGreaterThan(0);
    }
  });
});
