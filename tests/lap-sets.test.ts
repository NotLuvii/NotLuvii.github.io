import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lap, pit, roles } from "../src/content";
import { beatAt, BEATS, chapterStart, SPANS, TOTAL_SPAN, type StopId } from "../src/lap/chapters";
import { passageAt, TOP } from "../src/lap/look/passage";
import { projectAt } from "../src/lap/projects";
import { OVER } from "../src/lap/set/led";
import { carAt, during, laneLook, lightsLit, LOOKS, PIT_HUES, PIT_LOOKS } from "../src/lap/set/sets";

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
    expect(BEATS.paddock).toBe(roles.length + 2);
  });

  it("comes together before it pulls away: whole by the time it is rolling at 25 km/h", () => {
    const i = ids.indexOf("paddock");
    for (let left = 1; left >= 0; left -= 0.01) {
      const { flood } = passageAt(chapterStart(i + 1) - left / (TOTAL_SPAN - 1));
      if (flood * TOP > 25) expect(carAt("paddock", 1 - left / SPANS.paddock, 0).open, `${left.toFixed(2)} before the line`).toBe(0);
    }
  });

  it("stands on its wheels where it is parked: they turn only with the road, or as it launches", () => {
    for (const id of ids) expect(carAt(id, 0.5, 60).drive, id).toBe(0);
  });

  it("never jumps", () => {
    // A fiftieth of a screen at a time.
    for (const id of ids)
      for (let l = 0; l < 1; l += 0.02 / SPANS[id]) {
        const [a, b] = [carAt(id, l, 0), carAt(id, l + 0.02 / SPANS[id], 0)];
        expect(Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]), `${id} ${l}`).toBeLessThan(0.1);
        expect(Math.abs(a.open - b.open), `${id} ${l}`).toBeLessThan(0.12);
      }
  });
});

describe("the sets", () => {
  it("the start lights come on one by one, stay while the grid is read, and go out", () => {
    expect([0, 0.5, 1, 1.5, 2, 2.5, 60].map((s) => lightsLit(0.2, s))).toEqual([0, 1, 2, 3, 4, 5, 5]);
    expect(lightsLit(0.7, 60)).toBe(0);
  });

  it("each stands on black, its colour only in its lights, but for the paddock, which is white", () => {
    expect(Object.keys(LOOKS).sort()).toEqual([...ids].sort());
    for (const id of ids) {
      const { floor, studio, white, flow } = LOOKS[id];
      expect(white, id).toBe(id === "paddock" ? 1 : 0);
      // The light along the car is added to the picture: on white there would be nothing to see.
      expect(flow.some((v) => v > 0), id).toBe(id !== "paddock");
      if (id === "paddock") continue;
      // What is behind and under the car has no colour of its own, and next to no light.
      for (const c of [floor.color, studio.wall]) {
        expect(Math.max(...c), id).toBeLessThan(0.035);
        expect(Math.max(...c) - Math.min(...c), id).toBeLessThan(0.002);
      }
    }
  });

  it("no line, particle or lamp is drawn over a recording: it comes after them all", () => {
    const dir = new URL("../src/lap/set/", import.meta.url);
    const orders = readdirSync(dir).flatMap((f) => [...readFileSync(new URL(f, dir), "utf8").matchAll(/renderOrder = (-?\d+)/g)].map((m) => [f, Number(m[1])] as const));
    expect(orders.length).toBeGreaterThan(6);
    // But the insides of the car, which the camera flies through, where there is none.
    for (const [f, order] of orders) if (f !== "through.ts") expect(order, f).toBeLessThan(OVER);
  });
  it("what is drawn on a part comes with the camera's swing to it, and goes before the car does", () => {
    expect([during(1.3, 1.4, 2), during(1.5, 1.4, 2), during(2, 1.4, 0.6)]).toEqual([0, 1, 0]);
  });
});

describe("the pit lane's projects", () => {
  /** How far apart two colours are, whatever their strength: degrees between them. */
  const apart = (a: readonly number[], b: readonly number[]) => (Math.acos(a.reduce((s, v, i) => s + v * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b))) * 180) / Math.PI;

  it("each has a colour of its own, unlike the other projects'", () => {
    expect(PIT_HUES).toHaveLength(pit.length);
    const all = [...ids.slice(1, 4).map((id) => LOOKS[id].hue), ...PIT_HUES];
    all.forEach((a, i) => all.slice(i + 1).forEach((b, k) => expect(apart(a, b), `projects ${i + 1} and ${i + k + 2}`).toBeGreaterThan(25)));
  });

  it("each is lit its own way, on black, and gives its light over to the next", () => {
    PIT_LOOKS.forEach((l, k) => {
      expect(l.hue).toEqual(PIT_HUES[k]);
      expect(l.white).toBe(0);
      expect(laneLook(k)).toBe(l);
    });
    expect(new Set(PIT_LOOKS.map((l) => [l.rig.key.at, l.rig.rim.at].join())).size).toBe(pit.length);
    expect(laneLook(0.5).hue[0]).toBeCloseTo((PIT_HUES[0][0] + PIT_HUES[1][0]) / 2, 9);
    expect([laneLook(-1), laneLook(9)]).toEqual([PIT_LOOKS[0], PIT_LOOKS[2]]);
  });

  it("each has the panels of its name and of what it does", () => {
    pit.forEach((_, k) => {
      expect(projectAt(beatAt("pit-lane", 2 * k) + 1e-6)).toBe(k);
      expect(projectAt(beatAt("pit-lane", 2 * k + 2) - 1e-6)).toBe(k);
    });
    expect([projectAt(-1), projectAt(0), projectAt(1)]).toEqual([0, 0, pit.length - 1]);
  });
});
