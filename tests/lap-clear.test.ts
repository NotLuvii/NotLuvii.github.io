import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { lap, pit } from "../src/content";
import { BEATS, globalT, PANEL, panelFrom, SPANS, type StopId } from "../src/lap/chapters";
import { frameFov, frameShift, PHI } from "../src/lap/framing";
import type { Vec3 } from "../src/lap/keyframes";
import { isAfloat } from "../src/lap/look/passage";
import { shown } from "../src/lap/panels";
import { PATH } from "../src/lap/path";
import { away, SPOTS } from "../src/lap/set/car";
import { float, hang, overName, roam, roomFor } from "../src/lap/set/hover";
import { FOUND } from "../src/lap/set/evidence";
import { NUDGE, TO_WORDS } from "../src/lap/set/nudge";
import { beside, cameIn, carAt } from "../src/lap/set/sets";

/* What the paddock gets right, held to in the sectors too (docs/superpowers/specs/2026-12-23-drop-and-paddock-
   treatment-design.md). The words have the smaller golden share of a wide screen (--words in lap.css) and all of
   the car stays in the larger. A sector opens with all of the car over the project's name, and then goes in close
   to the part it is about, beside its words. */

/** The most of the screen's width the words take. */
const WORDS = 1 / PHI ** 2;
const SECTORS: StopId[] = ["f1-simulator", "lap-delta", "vehicle-counter"];
/** Every project: its stop, how many screens in it starts, for how many it is named, and the part of the car it is about. */
const PROJECTS: { stop: StopId; from: number; name: number; opens: number; part: string }[] = [
  ...SECTORS.map((stop) => ({ stop, from: 0, name: PANEL, opens: 0.8, part: lap.car.why[stop as keyof typeof lap.car.why].part })),
  ...pit.map((p, k) => ({ stop: "pit-lane" as const, from: panelFrom("pit-lane", 2 * k), name: panelFrom("pit-lane", 2 * k + 1) - panelFrom("pit-lane", 2 * k), opens: k ? 0.05 : 0.7, part: lap.car.whyPit[p.id as keyof typeof lap.car.whyPit].part })),
];
/** The words beside a part take no more than this of the screen (--words in lap.css, at its widest share). */
const BESIDE = 0.33;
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
function ends(stop: StopId, local: number, aspect: number, floats?: { time: number; pointer: Vec3; calm: number; pushed?: number; sway?: [number, number] }, only?: string): { from: number; to: number; foot: number; head: number } {
  const t = globalT(order.indexOf(stop), local);
  const pose = PATH(t);
  const { open } = carAt(stop, local, 0);
  const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect, 0.1, 1000);
  camera.position.set(...pose.pos);
  camera.lookAt(...pose.look);
  camera.rotateZ(MathUtils.degToRad(pose.roll));
  // The camera leans to the pointer too (stage.ts).
  if (floats?.sway) camera.rotateY(-MathUtils.degToRad(0.8) * floats.sway[0]).rotateX(-MathUtils.degToRad(0.8) * floats.sway[1]);
  camera.updateMatrixWorld();
  const [aside, up] = frameShift(pose.shift, aspect, 0);
  const [shift, turned] = [new Vector3(), new Quaternion()];
  if (floats) float(hang(floats.time, 1, open, floats.pointer, floats.calm), pose.pos, shift, turned);
  // Pushed by the pointer, to the left as it is seen.
  if (floats?.pushed) shift.addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 0), -floats.pushed);
  const at = boxes.filter((b) => !only || b.name === only).flatMap((b) => b.corners.map((c) => c.clone().add(new Vector3(...away(b.name, open))).applyQuaternion(turned).add(shift).project(camera)));
  const xs = at.map((p) => (p.x + aside + 1) / 2);
  return { from: Math.min(...xs), to: Math.max(...xs), foot: Math.max(...at.map((p) => (1 - p.y - up) / 2)), head: Math.min(...at.map((p) => (1 - p.y - up) / 2)) };
}

const SCREENS: [string, number][] = [
  ["4:3", 1024 / 768],
  ["16:10", 1440 / 900],
  ["16:9", 1920 / 1080],
  ["short, wide", 1366 / 657],
  ["ultrawide", 2560 / 1080],
];

describe("a project", () => {
  const all = PROJECTS.flatMap((p) => SCREENS.map(([name, aspect]) => [`${p.stop} at ${p.from.toFixed(1)}`, name, aspect, p] as const));
  /** In the pit lane it stands on the ground. */
  const afloat = all.filter(([, , , p]) => isAfloat(p.stop));
  it.each(all)("%s, on a %s screen: the whole car, large, in the middle, over its name", (_, __, aspect, { stop, from: start, name, opens }) => {
    for (let s = opens; s < name; s += 0.05) {
      const { from, to, foot, head } = ends(stop, (start + s) / SPANS[stop], aspect);
      const where = `${s.toFixed(2)} screens in: ${from.toFixed(3)}–${to.toFixed(3)}, down to ${foot.toFixed(3)}`;
      expect(from, where).toBeGreaterThan(0);
      expect(to, where).toBeLessThan(1);
      // In the middle: of the screen across, and between the menu and the name down it.
      expect(Math.abs((from + to) / 2 - 0.5), where).toBeLessThan(0.022);
      expect((head + foot) / 2, where).toBeGreaterThan(0.32);
      expect((head + foot) / 2, where).toBeLessThan(0.43);
      // Nose to nose it is tall for its width; and the squarest screens have the least of theirs to give.
      expect(Math.max(to - from, foot - head + 0.05), where).toBeGreaterThan(aspect > 2 ? 0.4 : aspect < 1.4 ? 0.45 : 0.5);
      expect(to - from, where).toBeGreaterThan(0.32);
      // The names' two lines, at their longest, start a third of the way up (e2e/lap.spec.ts measures them).
      expect(foot, where).toBeLessThan(0.67);
    }
  });

  // As a car is photographed: up close the wheel by the lens is twice the size of the one across from it.
  it.each(PROJECTS.map((p) => [`${p.stop} at ${p.from.toFixed(1)}`, p] as const))("%s: the whole car is taken from far off, through a long lens", (_, { stop, from: start, name, opens }) => {
    for (let s = opens; s < name; s += 0.05) {
      const { pos, look, fov } = PATH(globalT(order.indexOf(stop), (start + s) / SPANS[stop]));
      const eye = new Vector3(...pos);
      const way = new Vector3(...look).sub(eye).normalize();
      const deep = boxes.map((b) => b.middle.clone().sub(eye).dot(way));
      const where = `${s.toFixed(2)} screens in: ${eye.length().toFixed(1)} m off, ${fov.toFixed(1)} degrees`;
      expect(Math.max(...deep) / Math.min(...deep), where).toBeLessThan(1.5);
      expect(eye.length(), where).toBeGreaterThan(11);
      expect(fov, where).toBeLessThan(26);
      // And no recording hangs in that picture.
      expect(cameIn(eye.length()), where).toBe(0);
    }
  });

  // The names' first line starts at 0.67 of the way down, at their longest (e2e/lap.spec.ts).
  it.each(afloat)("%s, on a %s screen: it floats clear of its name, and stays in the picture, wherever the pointer is", (_, __, aspect, { stop, from: start, name, opens }) => {
    const [f, t, h, b] = [[1], [0], [1], [0]];
    for (let s = opens; s < name; s += 0.15)
      for (const px of [-1, 0, 1])
        for (const py of [-1, 0, 1])
          for (let time = 0; time < 60; time += 6) {
            const at = (start + s) / SPANS[stop];
            const room = roam(PATH(globalT(order.indexOf(stop), at)).focus, 0, 0);
            const { face, calm } = overName([px * room, py * room, 0], room, 1);
            const { from, to, foot, head } = ends(stop, at, aspect, { time, pointer: face, calm });
            f.push(from), t.push(to), h.push(head), b.push(foot);
          }
    const where = `${Math.min(...f).toFixed(3)}–${Math.max(...t).toFixed(3)}, ${Math.min(...h).toFixed(3)} to ${Math.max(...b).toFixed(3)}`;
    expect(Math.min(...f), where).toBeGreaterThan(0);
    expect(Math.max(...t), where).toBeLessThan(1);
    // Of the boxes round its parts, which are a little larger than they are.
    expect(Math.min(...h), where).toBeGreaterThan(-0.015);
    expect(Math.max(...b), where).toBeLessThan(0.725);
  });

  it.each(afloat)("%s, on a %s screen: its part stays put close up, however the car floats", (_, __, aspect, { stop, from: start, name, part }) => {
    for (const s of [name + 0.1, name + 0.6]) {
      const at = globalT(order.indexOf(stop), (start + s) / SPANS[stop]);
      const pose = PATH(at);
      const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect, 0.1, 1000);
      camera.position.set(...pose.pos);
      camera.lookAt(...pose.look);
      camera.updateMatrixWorld();
      const place = new Vector3(...(SPOTS[part]?.at ?? boxes.find((b) => b.name === part)!.middle.toArray()));
      const still = place.clone().project(camera);
      const calm = roam(pose.focus, 0, 0);
      let far = 0;
      for (const px of [-1, 0, 1])
        for (const py of [-1, 0, 1])
          for (let time = 0; time < 60; time += 6) {
            const [shift, turned] = [new Vector3(), new Quaternion()];
            float(hang(time, 1, 0, [px * calm, py * calm, 0], calm), pose.pos, shift, turned);
            const p = place.clone().applyQuaternion(turned).add(shift).project(camera);
            far = Math.max(far, Math.abs(p.x - still.x) / 2, Math.abs(p.y - still.y) / 2);
          }
      expect(far).toBeLessThan(0.1);
      expect(far).toBeGreaterThan(0.002);
    }
  });

  it("the vehicle counter's box fits the car: right round it, and no wider", () => {
    const all = boxes.flatMap((b) => b.corners);
    ([0, 1, 2] as const).forEach((a) => {
      const [lo, hi] = [Math.min(...all.map((c) => c.getComponent(a))), Math.max(...all.map((c) => c.getComponent(a)))];
      // Its wheels hang down a little.
      expect(lo - (a === 1 ? 0.055 : 0) - (FOUND.at[a] - FOUND.size[a] / 2), `${a}`).toBeGreaterThan(0);
      expect(FOUND.at[a] + FOUND.size[a] / 2 - hi, `${a}`).toBeGreaterThan(0);
      expect(FOUND.size[a] - (hi - lo), `${a}`).toBeLessThan(0.16);
    });
  });

  it("no two are named from the same place round the car", () => {
    const from = PROJECTS.map(({ stop, from: start, name }) => PATH(globalT(order.indexOf(stop), (start + name - 0.1) / SPANS[stop])).pos.map((v, i) => v - [0, 0.4, 0][i]));
    from.forEach((a, i) =>
      from.slice(i + 1).forEach((b, k) => {
        const apart = new Vector3(...a).angleTo(new Vector3(...b)) * MathUtils.RAD2DEG;
        expect(apart, `projects ${i + 1} and ${i + k + 2}`).toBeGreaterThan(25);
      })
    );
  });

  it.each(all)("%s, on a %s screen: its part, close up, right by the middle and clear of the words", (_, __, aspect, { stop, from: start, name, part }) => {
    for (let s = name + 0.05; s < name + 0.7; s += 0.05) {
      const pose = PATH(globalT(order.indexOf(stop), (start + s) / SPANS[stop]));
      const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect, 0.1, 1000);
      camera.position.set(...pose.pos);
      camera.lookAt(...pose.look);
      camera.updateMatrixWorld();
      const at = new Vector3(...(SPOTS[part]?.at ?? boxes.find((b) => b.name === part)!.middle.toArray()));
      expect(at.distanceTo(camera.position), `${s.toFixed(2)}`).toBeLessThan(3.4);
      const p = at.project(camera);
      const x = (p.x + frameShift(pose.shift, aspect, 0)[0] + 1) / 2;
      expect(x, `${s.toFixed(2)}`).toBeGreaterThan(BESIDE);
      expect(x, `${s.toFixed(2)}`).toBeLessThan(0.75);
      expect(Math.abs(p.y), `${s.toFixed(2)}`).toBeLessThan(1);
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
  // As far as the pointer can push it: most of the way it is loose, and its parts all of it.
  const pushed = NUDGE.most * TO_WORDS;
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
            const { from, to } = ends(stop, local, aspect, { time: 40 * local + 7 * px + 3 * py, pointer: roomFor([px, py, 0], carAt(stop, local, 0).open, 1), calm: 1, pushed });
            const clear = right ? 1 - WORDS - to : from - WORDS;
            expect(clear, `panel ${b + 1}, ${s.toFixed(2)} screens in, pointer ${px} ${py}: the car is at ${from.toFixed(3)}–${to.toFixed(3)}`).toBeGreaterThanOrEqual(0);
          }
      }
  });

  // How far in the words at the left of the skills reach: the longest line by the rear wing, as measured in the page.
  it.each([["16:10", 1440 / 900, 0.15], ["short, wide", 1366 / 657, 0.165]] as const)("on a %s screen, the rear wing keeps clear of its words among the skills", (_, aspect, words) => {
    const n = BEATS[stop];
    const length = SPANS[stop] / n;
    for (let s = 0; s <= length; s += 0.05) {
      if (shown(s, length, {}) < 0.5) continue;
      const local = (n - 1 + s / length) / n;
      for (const px of [-1, 0, 1])
        for (const py of [-1, 0, 1])
          for (let time = 0; time < 60; time += 4) {
            const pointer = roomFor([px, py, 0], 1, 0);
            const { from } = ends(stop, local, aspect, { time, pointer, calm: 1, pushed, sway: [px, py] }, "rear-wing");
            expect(from, `at ${local.toFixed(3)}, pointer ${px} ${py}, ${time} s`).toBeGreaterThan(words);
          }
    }
  });

  it.each(SCREENS)("on a %s screen, the car is large: it has the words' other side to itself", (_, aspect) => {
    const n = BEATS[stop];
    for (let b = 0; b < n - 1; b++) {
      const { from, to, head, foot } = ends(stop, (b + 0.5) / n, aspect);
      const [across, down] = [Math.min(1, to) - from, Math.min(1, foot) - Math.max(0, head)];
      expect(across * down, `panel ${b + 1}: ${across.toFixed(2)} by ${down.toFixed(2)}`).toBeGreaterThan(0.135);
    }
  });

  it.each([
    ["390 by 844", 390 / 844],
    ["412 by 839", 412 / 839],
  ])("on a phone of %s, the car stands over the words", (_, aspect) => {
    const n = BEATS[stop];
    // The longest of them, how the work is done, reach up to half way down such a screen.
    for (let x = 0.5; x <= n - 1.1; x += 0.05)
      for (let time = 0; time < 60; time += 3) expect(ends(stop, x / n, aspect, { time, pointer: [0, 0, 0], calm: 0.5 }).foot, `${x.toFixed(2)} panels in, at ${time} s`).toBeLessThan(0.5);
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
