import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lap, more, roles } from "../src/content";
import { BEATS, type StopId } from "../src/lap/chapters";
import { projectAt, PROJECTS } from "../src/lap/projects";
import { BOARDS, carAt, lightsLit, LOOKS, boardUp } from "../src/lap/set/sets";
import { SPANS } from "../src/lap/chapters";
import { FADE } from "../src/lap/panels";

const ids = lap.stops.map((s) => s.id) as StopId[];

/** The names in a GLB's node list. */
function nodes(file: string): string[] {
  const b = readFileSync(file);
  return (JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8")) as { nodes: { name?: string }[] }).nodes.map((n) => n.name ?? "");
}

describe("the car", () => {
  it.each(["car.glb", "car-light.glb"])("%s comes in the parts it is taken apart into, each naming what it is made of", (file) => {
    const names = nodes(`public/models/${file}`);
    for (const part of ["tub", "nose", "front-wing", "rear-wing", "cover", "engine", "floor", "pod-left", "pod-right", "suspension", "wheel-front-left", "wheel-front-right", "wheel-rear-left", "wheel-rear-right"])
      expect(names, part).toContain(part);
    const kinds = new Set(names.filter((n) => n.includes(":")).map((n) => n.split(":")[1].split(".")[0]));
    expect([...kinds].sort()).toEqual(["belt", "carbon", "disc", "lamp", "metal", "mirror", "paint", "rim", "tyre"]);
  });

  it("ships without a texture, so no sponsor's mark comes with it", () => {
    for (const f of ["car.glb", "car-light.glb"]) {
      const b = readFileSync(`public/models/${f}`);
      expect(JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"))).not.toHaveProperty("images");
    }
  });

  it("is whole everywhere but the paddock, and wholly open where the skills are read", () => {
    for (const id of ids.filter((i) => i !== "paddock")) for (let l = 0; l <= 1; l += 0.05) expect(carAt(id, l, 0).open, id).toBe(0);
    expect(carAt("paddock", 0.5 / BEATS.paddock, 0).open).toBe(0);
    expect(carAt("paddock", (BEATS.paddock - 0.5) / BEATS.paddock, 0).open).toBe(1);
    expect(carAt("paddock", 1, 0).open).toBe(0);
    expect(BEATS.paddock).toBe(roles.length + 3);
  });

  it("never jumps", () => {
    for (const id of ids)
      for (let l = 0; l < 1; l += 0.002) {
        const [a, b] = [carAt(id, l, 0), carAt(id, l + 0.002, 0)];
        expect(Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]), `${id} ${l}`).toBeLessThan(0.1);
        expect(Math.abs(a.open - b.open), `${id} ${l}`).toBeLessThan(0.06);
      }
  });
});

describe("the sets", () => {
  it("the start lights come on one by one, stay while the grid is read, and go out", () => {
    expect([0, 0.5, 1, 1.5, 2, 2.5, 60].map((s) => lightsLit(0.2, s))).toEqual([0, 1, 2, 3, 4, 5, 5]);
    expect(lightsLit(0.7, 60)).toBe(0);
  });

  it("each has a look, dark words only on the light one", () => {
    expect(Object.keys(LOOKS).sort()).toEqual([...ids].sort());
    expect(ids.filter((i) => LOOKS[i].ink === "dark")).toEqual(["paddock"]);
  });
});

describe("the pit lane's projects", () => {
  it("are all of them, the F1 simulator first", () => {
    expect(PROJECTS[0].title).toBe("F1 Driver Performance Indicator");
    expect(PROJECTS.map((p) => p.title).sort()).toEqual(more.map((p) => p.title).sort());
    expect(BOARDS).toBe(PROJECTS.length - 1);
  });

  it("each has an equal share of the chapter", () => {
    expect(projectAt(0, 7)).toBe(0);
    expect(projectAt(0.5, 7)).toBe(3);
    expect(projectAt(1, 7)).toBe(6);
    expect(projectAt(-1, 7)).toBe(0);
  });

  it("each board stands alone while its panel is read, and none jumps", () => {
    const n = BOARDS + 1;
    const share = FADE / (SPANS["pit-lane"] / n);
    const all = (here: number) => Array.from({ length: n }, (_, k) => boardUp(k, here, n));
    for (let k = 0; k < n; k++)
      for (const x of [share, 0.5, 1 - share]) expect(all(k + x).map((up) => Math.round(up * 1000) / 1000), `${k} at ${x}`).toEqual(all(0).map((_, i) => (i === k ? 1 : 0)));
    // The chapter opens on the first and closes on the last.
    expect(boardUp(0, 0, n)).toBe(1);
    expect(boardUp(n - 1, n, n)).toBe(1);
    for (let h = 0; h < n; h += 0.01) all(h).forEach((up, k) => expect(Math.abs(boardUp(k, h + 0.01, n) - up), `${k} at ${h}`).toBeLessThan(0.12));
  });
});
