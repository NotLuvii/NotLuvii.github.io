import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, globalT, SPANS, type StopId } from "../src/lap/chapters";
import { frameFov, frameShift, PHI } from "../src/lap/framing";
import { shown } from "../src/lap/panels";
import { PATH } from "../src/lap/path";
import { away } from "../src/lap/set/car";
import { carAt } from "../src/lap/set/sets";

/* The white room has no dark to set words on, so the car keeps out from behind them: they have the smaller
   golden share of a wide screen (--words in lap.css), and all of the car stays in the larger. */

/** The most of the screen's width the words take. */
const WORDS = 1 / PHI ** 2;
const stop: StopId = "paddock";
const index = lap.stops.findIndex((s) => s.id === stop);

/** Each part of the car as a box, in metres, from the model the site ships. */
let boxes: { name: string; corners: Vector3[] }[];
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder }).read("public/models/car.glb");
  boxes = doc.getRoot().listScenes()[0].listChildren().map((node) => {
    const { min, max } = getBounds(node);
    return { name: node.getName(), corners: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(...[0, 1, 2].map((a) => (i & (1 << a) ? max : min)[a]))) };
  });
});

/** Where the car ends on a screen of `aspect`, as shares of its width and height, as stage.ts draws it. */
function ends(local: number, aspect: number): { from: number; to: number; foot: number } {
  const pose = PATH(globalT(index, local));
  const { open } = carAt(stop, local, 0);
  const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect, 0.1, 1000);
  camera.position.set(...pose.pos);
  camera.lookAt(...pose.look);
  camera.rotateZ(MathUtils.degToRad(pose.roll));
  camera.updateMatrixWorld();
  const [aside, up] = frameShift(pose.shift, aspect, 0);
  const at = boxes.flatMap((b) => b.corners.map((c) => c.clone().add(new Vector3(...away(b.name, open))).project(camera)));
  const xs = at.map((p) => (p.x + aside + 1) / 2);
  return { from: Math.min(...xs), to: Math.max(...xs), foot: Math.max(...at.map((p) => (1 - p.y - up) / 2)) };
}

describe("the car and the words in the paddock", () => {
  it.each([
    ["4:3", 1024 / 768],
    ["16:10", 1440 / 900],
    ["16:9", 1920 / 1080],
    ["short, wide", 1366 / 657],
    ["ultrawide", 2560 / 1080],
  ])("on a %s screen, no part of the car is behind the words while they are read", (_, aspect) => {
    const n = BEATS[stop];
    const length = SPANS[stop] / n;
    // Every panel but the last: the skills stand round the whole open car, with a line to each part.
    for (let b = 0; b < n - 1; b++)
      for (let s = 0; s <= length; s += 0.05) {
        if (shown(s, length, { opens: b === 0 }) < 0.5) continue;
        const local = (b + s / length) / n;
        const right = PATH(globalT(index, (b + 0.5) / n)).shift < 0;
        const { from, to } = ends(local, aspect);
        const clear = right ? 1 - WORDS - to : from - WORDS;
        expect(clear, `panel ${b + 1}, ${s.toFixed(2)} screens in: the car is at ${from.toFixed(3)}–${to.toFixed(3)}`).toBeGreaterThanOrEqual(0);
      }
  });

  it.each([
    ["390 by 844", 390 / 844],
    ["412 by 839", 412 / 839],
  ])("on a phone of %s, the car stands over the longest words, how the work is done", (_, aspect) => {
    const n = BEATS[stop];
    // Those words reach up to 46% of the way down such a screen.
    for (let x = n - 1.9; x <= n - 1.1; x += 0.05) expect(ends(x / n, aspect).foot, `${x.toFixed(2)} panels in`).toBeLessThan(0.46);
  });
});
