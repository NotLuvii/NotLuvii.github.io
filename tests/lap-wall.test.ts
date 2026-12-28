import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { lap, pit } from "../src/content";
import { globalT, panelFrom, SPANS, type StopId } from "../src/lap/chapters";
import { frameFov, frameShift } from "../src/lap/framing";
import { SHARP, cocAt } from "../src/lap/look/dof";
import { PATH } from "../src/lap/path";
import { pitRead, READING } from "../src/lap/screens";
import { wallAt, type WallOf, WALLS } from "../src/lap/set/wall";

/* Each project's recording, on a wall of lamps beyond the part of the car it is about: large, sharp, and clear of the
   page's menu and the words, on every screen, for as long as it plays. */

const order = lap.stops.map((s) => s.id) as StopId[];
const PROJECTS: { of: WallOf; stop: StopId; plays: [number, number] }[] = [
  ...(["f1-simulator", "lap-delta", "vehicle-counter"] as const).map((stop) => ({ of: stop, stop, plays: READING[stop] })),
  ...pit.map((_, k) => ({ of: k as WallOf, stop: "pit-lane" as const, plays: pitRead(k) })),
];
const WIDE: [string, number, number][] = [["4:3", 1024, 768], ["16:10", 1440, 900], ["16:9", 1920, 1080], ["short, wide", 1366, 657], ["ultrawide", 2560, 1080]];
const TALL: [string, number, number][] = [["a phone", 390, 844], ["a wider phone", 412, 839], ["a tablet", 768, 1024]];

function seen(of: WallOf, stop: StopId, local: number, aspect: number) {
  const pose = PATH(globalT(order.indexOf(stop), local));
  const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect, 0.1, 1000);
  camera.position.set(...pose.pos);
  camera.lookAt(...pose.look);
  camera.rotateZ(MathUtils.degToRad(pose.roll));
  camera.updateMatrixWorld();
  const [aside, up] = frameShift(pose.shift, aspect, 0);
  const { corners } = wallAt(of, aspect);
  const at = corners.map((c) => new Vector3(...c));
  const depth = at.map((c) => -c.clone().applyMatrix4(camera.matrixWorldInverse).z);
  const p = at.map((c) => c.clone().project(camera));
  const [xs, ys] = [p.map((v) => (v.x + aside + 1) / 2), p.map((v) => (1 - v.y - up) / 2)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys), depth, pose };
}

describe("a project's screen", () => {
  for (const { of, stop, plays } of PROJECTS) {
    const name = typeof of === "number" ? pit[of].title : of;
    const moments = [0, 0.25, 0.5, 0.75, 1].map((k) => plays[0] + k * (plays[1] - plays[0]));
    it.each(WIDE)(`${name}, on a %s screen: large, right of the words and under the menu`, (_, w, h) => {
      for (const local of moments) {
        const s = seen(of, stop, local, w / h);
        const where = JSON.stringify([s.left, s.right, s.top, s.bottom].map((v) => +v.toFixed(3)));
        expect(s.left, where).toBeGreaterThan(0.33);
        expect(s.right, where).toBeLessThan(1.0);
        expect(s.top * h, where).toBeGreaterThan(52);
        // As large as the room beside the words and over the part lets it be.
        expect(Math.max((s.right - s.left) / 0.52, (s.bottom - s.top) / 0.52), where).toBeGreaterThan(1);
      }
    });
    it.each(TALL)(`${name}, on %s: across it, over the words and under the menu`, (_, w, h) => {
      for (const local of moments) {
        const s = seen(of, stop, local, w / h);
        const where = JSON.stringify([s.left, s.right, s.top, s.bottom].map((v) => +v.toFixed(3)));
        expect(s.left, where).toBeGreaterThan(0);
        expect(s.right, where).toBeLessThan(1);
        expect(s.top * h, where).toBeGreaterThan(52);
        expect(s.bottom, where).toBeLessThan(0.42);
        expect(Math.max((s.right - s.left) / 0.82, (s.bottom - s.top) / 0.24), where).toBeGreaterThan(1);
      }
    });
    it(`${name}: sharp, with the part before it`, () => {
      for (const local of moments) {
        const { depth, pose } = seen(of, stop, local, 1.6);
        for (const z of [...depth, pose.focus]) expect(Math.abs(cocAt(z, pose.focus, pose.deep)), `${z}`).toBeLessThan(SHARP + 0.06);
      }
    });
    it(`${name}: over the ground, and clear of the car`, () => {
      for (const [, w, h] of [...WIDE, ...TALL]) {
        for (const [x, y, z] of wallAt(of, w / h).corners) {
          expect(y).toBeGreaterThan(0.08);
          expect(Math.abs(x) > 1.1 || z > 2.9 || z < -2.4, `${[x, y, z]}`).toBe(true);
        }
      }
    });
  }
  it("there is one for each project", () => expect(Object.keys(WALLS)).toHaveLength(PROJECTS.length));
  it("the pit lane's names are read before its screen comes down", () => expect(panelFrom("pit-lane", 1)).toBeLessThan(pitRead(0)[0] * SPANS["pit-lane"]));
});
