import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, globalT, SPANS, type StopId } from "../src/lap/chapters";
import { frameFov, frameShift, PHI } from "../src/lap/framing";
import type { Vec3 } from "../src/lap/keyframes";
import { shown } from "../src/lap/panels";
import { PATH } from "../src/lap/path";
import { away, SPOTS } from "../src/lap/set/car";
import { partsAt } from "../src/lap/set/choreography";
import { float, hang } from "../src/lap/set/hover";
import { beside, carAt } from "../src/lap/set/sets";

/* What the paddock gets right, held to in the sectors too (docs/superpowers/specs/2026-12-23-drop-and-paddock-
   treatment-design.md). The words have the smaller golden share of a wide screen (--words in lap.css) and all of
   the car stays in the larger. A sector opens with all of the car over the project's name, and then goes in close
   to the part it is about, beside its words. */

/** The most of the screen's width the words take. */
const WORDS = 1 / PHI ** 2;
const SECTORS: StopId[] = ["f1-simulator", "lap-delta", "vehicle-counter"];
const order = lap.stops.map((s) => s.id) as StopId[];

/** Each part of the car as a box, in metres, from the model the site ships. */
let boxes: { name: string; corners: Vector3[]; middle: Vector3 }[];
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder }).read("public/models/car.glb");
  boxes = doc.getRoot().listScenes()[0].listChildren().map((node) => {
    const { min, max } = getBounds(node);
    return { name: node.getName(), middle: new Vector3(...min).add(new Vector3(...max)).multiplyScalar(0.5), corners: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(...[0, 1, 2].map((a) => (i & (1 << a) ? max : min)[a]))) };
  });
});

/** Where the car ends on a screen of `aspect`, as shares of its width and height, as stage.ts draws it. */
function ends(stop: StopId, local: number, aspect: number, floats?: { time: number; pointer: Vec3; calm: number }): { from: number; to: number; foot: number } {
  const t = globalT(order.indexOf(stop), local);
  const pose = PATH(t);
  const moved = partsAt(t);
  const { open } = carAt(stop, local, 0);
  const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect, 0.1, 1000);
  camera.position.set(...pose.pos);
  camera.lookAt(...pose.look);
  camera.rotateZ(MathUtils.degToRad(pose.roll));
  camera.updateMatrixWorld();
  const [aside, up] = frameShift(pose.shift, aspect, 0);
  const [shift, turned] = [new Vector3(), new Quaternion()];
  if (floats) float(hang(floats.time, 1, open, floats.pointer, floats.calm), pose.pos, shift, turned);
  const at = boxes.flatMap((b) => {
    const m = moved[b.name];
    const turn = m && new Euler(...m.turn, "YXZ");
    return b.corners.map((c) => {
      const p = c.clone();
      if (m) p.sub(b.middle).applyEuler(turn!).add(b.middle).add(new Vector3(...m.at));
      p.add(new Vector3(...away(b.name, open)));
      return p.applyQuaternion(turned).add(shift).project(camera);
    });
  });
  const xs = at.map((p) => (p.x + aside + 1) / 2);
  return { from: Math.min(...xs), to: Math.max(...xs), foot: Math.max(...at.map((p) => (1 - p.y - up) / 2)) };
}

const SCREENS: [string, number][] = [
  ["4:3", 1024 / 768],
  ["16:10", 1440 / 900],
  ["16:9", 1920 / 1080],
  ["short, wide", 1366 / 657],
  ["ultrawide", 2560 / 1080],
];

describe("a sector, as the paddock does it", () => {
  /** Every place in a stop where a panel can be read, a twentieth of a screen apart: its panel, how far into it, and where in the stop. */
  const reading = (stop: StopId) => {
    const n = BEATS[stop];
    const length = SPANS[stop] / n;
    return Array.from({ length: n }, (_, b) => b).flatMap((b) =>
      Array.from({ length: Math.round(length / 0.05) }, (_, k) => k * 0.05)
        .filter((s) => shown(s, length, { opens: b === 0, ends: b === n - 1, turns: stop === "pit-lane" }) >= 0.5)
        .map((s) => ({ b, s, local: (b + s / length) / n })),
    );
  };

  it.each(SECTORS.flatMap((stop) => SCREENS.map(([name, aspect]) => [stop, name, aspect] as const)))("%s, on a %s screen: the whole car, large, over the project's name", (stop, _, aspect) => {
    for (let s = 0.75; s <= 1.4; s += 0.05) {
      const { from, to, foot } = ends(stop, s / SPANS[stop], aspect);
      const where = `${s.toFixed(2)} screens in: ${from.toFixed(3)}–${to.toFixed(3)}, down to ${foot.toFixed(3)}`;
      expect(from, where).toBeGreaterThan(0);
      expect(to, where).toBeLessThan(1);
      expect(to - from, where).toBeGreaterThan(aspect > 2 ? 0.45 : 0.55);
      // The names' two lines, at their longest, start a third of the way up (e2e/lap.spec.ts measures them).
      expect(foot, where).toBeLessThan(0.67);
    }
  });

  it.each(SECTORS.flatMap((stop) => SCREENS.map(([name, aspect]) => [stop, name, aspect] as const)))("%s, on a %s screen: the part it is about is large, beside its words", (stop, _, aspect) => {
    const { part } = lap.car.why[stop as keyof typeof lap.car.why];
    for (let s = 1.45; s < 2.75; s += 0.05) {
      const t = globalT(order.indexOf(stop), s / SPANS[stop]);
      const pose = PATH(t);
      const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect, 0.1, 1000);
      camera.position.set(...pose.pos);
      camera.lookAt(...pose.look);
      camera.updateMatrixWorld();
      const at = new Vector3(...(SPOTS[part]?.at ?? boxes.find((b) => b.name === part)!.middle.toArray())).add(new Vector3(...(partsAt(t)[SPOTS[part]?.part ?? part]?.at ?? [0, 0, 0])));
      expect(at.distanceTo(camera.position), `${s.toFixed(2)}`).toBeLessThan(2.6);
      const p = at.project(camera);
      const x = (p.x + frameShift(pose.shift, aspect, 0)[0] + 1) / 2;
      const [low, high] = pose.shift > 0 ? [WORDS, 1] : [0, 1 - WORDS];
      expect(x, `${s.toFixed(2)}`).toBeGreaterThan(low);
      expect(x, `${s.toFixed(2)}`).toBeLessThan(high);
    }
  });

  it.each(SCREENS)("the pit lane, on a %s screen: no part of the car is behind the words, nor while one project gives way to the next", (_, aspect) => {
    for (const { b, s, local } of reading("pit-lane")) {
      const right = PATH(globalT(order.indexOf("pit-lane"), local)).shift < 0;
      expect(right, `panel ${b + 1}, ${s.toFixed(2)} screens in: the words' side`).toBe(b % 2 === 0);
      const { from, to } = ends("pit-lane", local, aspect);
      expect(right ? 1 - WORDS - to : from - WORDS, `panel ${b + 1}, ${s.toFixed(2)} screens in: the car is at ${from.toFixed(3)}–${to.toFixed(3)}`).toBeGreaterThanOrEqual(-0.015);
    }
  });

  it.each(SECTORS)("%s: the camera is never quite still while the words are read", (stop) => {
    for (const b of [0, 1, 2])
      for (let s = b === 0 ? 0.7 : 0.05; s < 1.1; s += 0.1) {
        const [a, c] = [s, s + 0.1].map((x) => PATH(globalT(order.indexOf(stop), (b * 1.4 + x) / SPANS[stop])).pos);
        expect(Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), `panel ${b + 1}, ${s.toFixed(2)}`).toBeGreaterThan(0.004);
      }
  });

  it.each(SECTORS)("%s: its screen is there for what the tool does, and out of the way of its name", (stop) => {
    const share = SPANS[stop] / BEATS[stop];
    const down = (into: number) => beside(into, SPANS[stop] - into, share);
    for (let x = share + 0.05; x < 2 * share; x += 0.05) expect(down(x), `${x}`).toBeGreaterThan(0.99);
    // And up for the falls and the dives, on both sides.
    for (const x of [-0.5, 0, 0.5, 1, 3.7, 4, 4.5]) expect(down(x), `${x}`).toBe(0);
  });
});

describe("the car and the words in the paddock", () => {
  const stop: StopId = "paddock";
  const index = order.indexOf(stop);
  it.each(SCREENS)("on a %s screen, no part of the car is behind the words while they are read", (_, aspect) => {
    const n = BEATS[stop];
    const length = SPANS[stop] / n;
    // Every panel but the last: the skills stand round the whole open car, with a line to each part.
    for (let b = 0; b < n - 1; b++)
      for (let s = 0; s <= length; s += 0.05) {
        if (shown(s, length, { opens: b === 0 }) < 0.5) continue;
        const local = (b + s / length) / n;
        const right = PATH(globalT(index, (b + 0.5) / n)).shift < 0;
        // Wherever the pointer is, and wherever the car has drifted.
        for (const px of [-1, 0, 1])
          for (const py of [-1, 0, 1]) {
            const { from, to } = ends(stop, local, aspect, { time: 40 * local + 7 * px + 3 * py, pointer: [px, py, 0], calm: 1 });
            const clear = right ? 1 - WORDS - to : from - WORDS;
            expect(clear, `panel ${b + 1}, ${s.toFixed(2)} screens in, pointer ${px} ${py}: the car is at ${from.toFixed(3)}–${to.toFixed(3)}`).toBeGreaterThanOrEqual(0);
          }
      }
  });

  it.each([
    ["390 by 844", 390 / 844],
    ["412 by 839", 412 / 839],
  ])("on a phone of %s, the car stands over the longest words, how the work is done", (_, aspect) => {
    const n = BEATS[stop];
    // Those words reach up to 46% of the way down such a screen.
    for (let x = n - 1.9; x <= n - 1.1; x += 0.05)
      for (let time = 0; time < 60; time += 3) expect(ends(stop, x / n, aspect, { time, pointer: [0, 0, 0], calm: 0.5 }).foot, `${x.toFixed(2)} panels in, at ${time} s`).toBeLessThan(0.46);
  });
});

describe("the finish", () => {
  it.each(SCREENS)("on a %s screen: the whole car stands in the frame, right of the words, until it goes", (_, aspect) => {
    for (const local of [0.4, 0.6, 1]) {
      const { from, to } = ends("contact", local, aspect);
      expect(from - WORDS).toBeGreaterThanOrEqual(0);
      expect(to).toBeLessThanOrEqual(1);
    }
  });
});
