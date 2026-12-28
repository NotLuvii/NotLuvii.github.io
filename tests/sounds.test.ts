import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SITE_SOUNDS, SOUNDS } from "../src/lap/sound/files";
import { apart, level, mp3, plan, SPECS } from "../tools/sounds.mjs";

describe("npm run sounds", () => {
  it("knows the same names as the site", () => expect(Object.keys(SPECS)).toEqual([...SOUNDS]));

  it("makes only what it knows and what has a licence", () => {
    const p = plan(["music.wav", "V10-Low.FLAC", "car-drop.mp3", "garage.wav", "holiday.wav", "licences.txt", "What to put here.txt"], "music: my own song\nv10-low - recorded by A. Person, CC0\ncar-drop\n");
    expect(p.make).toMatchObject([{ name: "music", file: "music.wav" }, { name: "v10-low", file: "V10-Low.FLAC" }]);
    expect(p.unlicensed).toEqual(["car-drop.mp3", "garage.wav"]);
    expect(p.unknown).toEqual(["holiday.wav"]);
  });

  it("takes a licence line only for the very name, and only when it says something", () => {
    const of = (file: string, line: string) => plan([file], line).make.length;
    expect(of("music.wav", "music: Night Drive by A. Person, CC BY 4.0")).toBe(1);
    expect(of("music.wav", "music.wav = my own song")).toBe(1);
    expect(of("garage.wav", "garage - freesound, CC0")).toBe(1);
    for (const line of ["music-video: CC0", "music video - CC0", "musical: CC0", "music:", "music", "music: ?", "music: no licence yet", "music: unknown", "music: TODO"]) expect(of("music.wav", line), line).toBe(0);
    expect(of("garage.wav", "garage door - CC0")).toBe(0);
  });

  it("never writes among the originals", () => {
    expect(apart("C:/a/originals", "C:/b/files")).toBe(true);
    for (const [a, b] of [["C:/a", "C:/a"], ["C:/a", "C:/a/files"], ["C:/a/originals", "C:/a"]]) expect(apart(a, b), `${a} ${b}`).toBe(false);
    expect(apart("C:/a", "C:/ab")).toBe(true);
  });

  it("levels a sound without clipping it, and drops the silence before a hit", () => {
    const x = Float32Array.from({ length: 1000 }, (_, i) => (i < 400 ? 0 : 0.1 * Math.sin(i)));
    const [hit] = level([x], { peak: 0.85, trim: true });
    expect(hit.length).toBeLessThanOrEqual(600);
    expect(Math.max(...hit.map(Math.abs))).toBeCloseTo(0.85, 2);
    const spiky = new Float32Array(1000);
    spiky[500] = 1;
    expect(Math.max(...level([spiky], { rms: 0.14 })[0])).toBeLessThanOrEqual(0.9501);
    expect(level([new Float32Array(10)], { rms: 0.14 })[0].length).toBe(10);
  });

  it("writes MP3", () => {
    const out = mp3([Float32Array.from({ length: 44100 }, (_, i) => 0.3 * Math.sin(i / 20))], 96);
    expect(out[0]).toBe(0xff);
    expect(out.length).toBeGreaterThan(9000);
    expect(out.length).toBeLessThan(15000);
  });

  it("leaves the site's own sounds alone: they aren't among its names", () => {
    for (const n of SITE_SOUNDS) expect(Object.keys(SPECS)).not.toContain(n);
  });

  it("every recording on the site is credited in the README", () => {
    const dir = "src/lap/sound/files";
    const readme = readFileSync("README.md", "utf8");
    for (const f of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".mp3")) : []) expect(readme, f).toContain(`\`${f}\``);
  });
});

describe("the site's own sounds", () => {
  it("are all there, each an MP3", () => {
    for (const n of SITE_SOUNDS) {
      const file = readFileSync(`src/lap/sound/files/${n}.mp3`);
      const hasID3 = file.subarray(0, 3).toString("ascii") === "ID3";
      const hasMP3Frame = file[0] === 0xff && (file[1] & 0xe0) === 0xe0;

      expect(hasID3 || hasMP3Frame, n).toBe(true);
    }
  });

  it("are all there is: nothing on the page makes a sound in code", () => {
    const dir = "src/lap/sound";
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".ts"))) expect(readFileSync(`${dir}/${f}`, "utf8"), f).not.toMatch(/Oscillator|ConstantSource|PeriodicWave|Convolver|Math\.random|rng\(/);
  });
});
