import { readFileSync } from "node:fs";
import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { globalT } from "../src/lap/chapters";
import { LANDMARKS } from "../src/lap/landmarks";
import { PATH } from "../src/lap/path";
import { place } from "../src/lap/world/placement";
import { canvasSize, coverRect, frameAt, READING, type ToolStop } from "../src/lap/screens";
import { rowSize, rowsLit, towerRows } from "../src/lap/world/tower";

const resume = JSON.parse(readFileSync("public/sequences/resume/manifest.json", "utf8")) as { result: { matched: string[]; missing: string[] } };

const stops = lap.stops.map((s) => s.id);
/** What each tool's reading shot holds: Sector 1's screen, Sector 2's timing tower and the screen beside
    it, Sector 3's camera bridge. */
const LOOKS_AT: Record<ToolStop, string[]> = { "scam-detection": ["screen"], "resume-analyzer": ["tower", "screen"], "vehicle-counter": ["bridge"] };

describe("the screens", () => {
  it("plays each recording across its reading window, first frame to last", () => {
    const w = READING["scam-detection"];
    expect(frameAt(w[0], w, 74)).toBe(0);
    expect(frameAt(w[1], w, 74)).toBe(73);
    expect(frameAt(0, w, 74)).toBe(0);
    expect(frameAt(1, w, 74)).toBe(73);
    for (let l = 0; l < 1; l += 0.01) expect(frameAt(l + 0.01, w, 74)).toBeGreaterThanOrEqual(frameAt(l, w, 74));
  });

  it("each window plays while its landmarks are wholly in view, and ends just before they leave", () => {
    // In a 16:10 window. Sector 2's shot holds the tower and the screen beside it.
    const inView = (stop: ToolStop, local: number) =>
      LOOKS_AT[stop].every((kind) => {
        const l = LANDMARKS.find((l) => l.stop === stop && l.kind === kind)!;
        const pose = PATH(globalT(stops.indexOf(stop), local));
        const camera = new PerspectiveCamera(pose.fov, 16 / 10, 0.1, 2000);
        camera.position.set(...pose.pos);
        camera.lookAt(...pose.look);
        camera.rotateZ(MathUtils.degToRad(pose.roll));
        camera.updateMatrixWorld();
        const { position, yaw } = place(l, kind === "bridge" ? "track" : "reader");
        const [w, h, d] = l.size;
        const corners: Vector3[] = [];
        for (const x of [-w / 2, w / 2]) for (const y of [l.height, l.height + h]) for (const z of [-d / 2, d / 2]) corners.push(new Vector3(x, y, z).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(new Vector3(...position)));
        return corners.every((v) => v.clone().applyMatrix4(camera.matrixWorldInverse).z < 0 && Math.abs(v.clone().project(camera).x) <= 1 && Math.abs(v.clone().project(camera).y) <= 1);
      });
    for (const [stop, [from, to]] of Object.entries(READING) as [ToolStop, [number, number]][]) {
      for (let local = from; local <= to + 1e-9; local += 0.01) expect(inView(stop, local), `${stop} at ${local.toFixed(2)}`).toBe(true);
      // The last frame holds in view a moment, but the window doesn't stop well short of the turn away.
      expect(inView(stop, to + 0.02), `${stop}: held in view past the window's end`).toBe(true);
      expect(inView(stop, to + 0.08), `${stop}: gone soon after the window's end`).toBe(false);
    }
  });

  it("fills a 16:9 face with a 16:10 view, without stretching, inside the frame", () => {
    const r = coverRect([1600, 1000], [400, 75, 1200, 750], 16 / 9);
    expect(r[2] / r[3]).toBeCloseTo(16 / 9, 3);
    expect(r[0]).toBeGreaterThanOrEqual(0);
    expect(r[1]).toBeGreaterThanOrEqual(0);
    expect(r[0] + r[2]).toBeLessThanOrEqual(1600);
    expect(r[1] + r[3]).toBeLessThanOrEqual(1000);
  });

  it("keeps the view's middle, and fills from the whole frame without a view", () => {
    const r = coverRect([1600, 1000], [400, 300, 400, 300], 16 / 9);
    expect(r[0] + r[2] / 2).toBeCloseTo(600, 6);
    expect(r[1] + r[3] / 2).toBeCloseTo(450, 6);
    const whole = coverRect([1600, 1000], null, 16 / 9);
    expect(whole[2]).toBe(1600);
    expect(whole[3]).toBeCloseTo(900, 6);
    expect(whole[1]).toBeCloseTo(50, 6);
    // A view near the frame's edge is moved inside it, never cut.
    const edge = coverRect([1600, 1000], [1300, 800, 300, 200], 16 / 9);
    expect(edge[0] + edge[2]).toBeLessThanOrEqual(1600 + 1e-9);
    expect(edge[1] + edge[3]).toBeLessThanOrEqual(1000 + 1e-9);
  });

  it("sizes the canvases by tier", () => {
    expect(canvasSize("screen", "low")).toEqual([512, 288]);
    expect(canvasSize("screen", "med")).toEqual([1024, 576]);
    expect(canvasSize("strip", "low")).toEqual([512, 94]);
    expect(canvasSize("strip", "high")).toEqual([1024, 188]);
  });
});

describe("the timing tower", () => {
  it("lists the shared skills, then the missing ones, as the recording found them", () => {
    const rows = towerRows(resume.result);
    expect(rows.map((r) => r.skill)).toEqual([...resume.result.matched, ...resume.result.missing]);
    expect(rows.filter((r) => r.shared)).toHaveLength(6);
    expect(rows.filter((r) => r.shared).map((r) => r.skill)).toEqual(resume.result.matched);
    expect(rows).toHaveLength(10); // one per tower-row mesh
  });

  it("lights the rows top down through the reading window, and unlights them going back", () => {
    const w = READING["resume-analyzer"];
    expect(rowsLit(w[0] - 0.01, w, 10)).toBe(0);
    expect(rowsLit(w[0], w, 10)).toBe(0);
    expect(rowsLit(w[1], w, 10)).toBe(10);
    expect(rowsLit(1, w, 10)).toBe(10);
    expect(rowsLit((w[0] + w[1]) / 2, w, 10)).toBe(5);
    for (let l = 0; l < 1; l += 0.01) expect(rowsLit(l + 0.01, w, 10)).toBeGreaterThanOrEqual(rowsLit(l, w, 10));
  });

  it("sizes each row's canvas to the row's face, 4 m by 1.3 m, so its words aren't stretched", () => {
    for (const tier of ["low", "med"] as const) {
      const [w, h] = rowSize(tier);
      expect(w / h, tier).toBeCloseTo(4 / 1.3, 1);
    }
    expect(rowSize("low")[0]).toBe(256);
    expect(rowSize("high")[0]).toBe(512);
  });
});
