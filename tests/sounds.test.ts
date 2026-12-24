import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SOUNDS } from "../src/lap/sound/files";
import { level, mp3, plan, SPECS } from "../tools/sounds.mjs";

describe("npm run sounds", () => {
  it("knows the same names as the site", () => expect(Object.keys(SPECS)).toEqual([...SOUNDS]));

  it("makes only what it knows and what has a licence", () => {
    const p = plan(["music.wav", "V10-Low.FLAC", "car-drop.mp3", "garage.wav", "holiday.wav", "licences.txt", "What to put here.txt"], "music: my own song\nv10-low - recorded by A. Person, CC0\ncar-drop\n");
    expect(p.make).toEqual([{ name: "music", file: "music.wav" }, { name: "v10-low", file: "V10-Low.FLAC" }]);
    expect(p.unlicensed).toEqual(["car-drop.mp3", "garage.wav"]);
    expect(p.unknown).toEqual(["holiday.wav"]);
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

  it("every recording on the site is credited in the README", () => {
    const dir = "src/lap/sound/files";
    const readme = readFileSync("README.md", "utf8");
    for (const f of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".mp3")) : []) expect(readme, f).toContain(`\`${f}\``);
  });
});
