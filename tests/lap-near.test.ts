import { Box3, MathUtils, Mesh, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { lap } from "../src/content";
import { BEATS, globalT, SPANS, type StopId } from "../src/lap/chapters";
import { frameFov, frameShift } from "../src/lap/framing";
import { shown } from "../src/lap/panels";
import { PATH } from "../src/lap/path";
import { buildNear, NEAR } from "../src/lap/set/near";

const order = lap.stops.map((s) => s.id) as StopId[];

/** Where each thing's box ends on a wide screen: across (0–1) and how far up from the foot its top is. */
function seen(stop: StopId, local: number) {
  const pose = PATH(globalT(order.indexOf(stop), local));
  const camera = new PerspectiveCamera(frameFov(pose.fov, 1.6), 1.6, 0.1, 100);
  camera.position.set(...pose.pos);
  camera.lookAt(...pose.look);
  camera.rotateZ(MathUtils.degToRad(pose.roll));
  camera.updateMatrixWorld();
  const [aside, up] = frameShift(pose.shift, 1.6, 0);
  const group = buildNear(stop)!;
  group.updateMatrixWorld(true);
  return group.children.map((thing) => {
    const box = new Box3().setFromObject(thing);
    // Its own corners, turned as it stands: a box along the world's axes would be bigger than it is.
    const at: Vector3[] = [];
    thing.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox as Box3;
      for (let i = 0; i < 8; i++) at.push(new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld));
    });
    const front = at.every((p) => p.clone().applyMatrix4(camera.matrixWorldInverse).z < -0.2);
    const q = at.map((p) => p.project(camera));
    return { front, away: camera.position.distanceTo(box.getCenter(new Vector3())), left: (Math.min(...q.map((p) => p.x)) + aside + 1) / 2, right: (Math.max(...q.map((p) => p.x)) + aside + 1) / 2, top: (Math.max(...q.map((p) => p.y)) + up + 1) / 2 };
  });
}

describe("what passes close to the lens", () => {
  it("is in the three sectors, and not in the paddock, which is right as it is", () => {
    expect(Object.keys(NEAR).sort()).toEqual(["f1-simulator", "lap-delta", "vehicle-counter"]);
    expect(buildNear("paddock")).toBeUndefined();
  });

  it.each(Object.keys(NEAR) as StopId[])("%s: keeps to the foot of the frame, under the words, and is there for a good part of it", (stop) => {
    const n = BEATS[stop];
    const length = SPANS[stop] / n;
    let empty = 0;
    let all = 0;
    for (let b = 0; b < n; b++)
      for (let s = 0; s < length; s += 0.05) {
        if (shown(s, length, { opens: b === 0, ends: b === n - 1 }) < 0.5) continue;
        const there = seen(stop, (b + s / length) / n).filter((o) => o.front && o.right > 0 && o.left < 1 && o.top > 0);
        for (const o of there) expect(o.top, `panel ${b + 1}, ${s.toFixed(2)} screens in`).toBeLessThan(0.24);
        all++;
        if (!there.length) empty++;
      }
    expect(empty / all).toBeLessThan(0.6);
  });

  it("is made of few draws", () => {
    for (const stop of Object.keys(NEAR) as StopId[]) {
      let meshes = 0;
      buildNear(stop)!.traverse((o) => o instanceof Mesh && meshes++);
      expect(meshes).toBeLessThanOrEqual(10);
    }
  });
});
