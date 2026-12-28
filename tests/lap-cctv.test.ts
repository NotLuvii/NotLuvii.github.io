import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { lap } from "../src/content";
import { globalT } from "../src/lap/chapters";
import { frameFov, frameShift } from "../src/lap/framing";
import { PATH } from "../src/lap/path";
import { READING } from "../src/lap/screens";
import { CCTV } from "../src/lap/set/build";
import { wallAt } from "../src/lap/set/wall";

describe("the vehicle counter's camera", () => {
  it("has its arm against the pole it hangs on, and the pole goes past it", () => {
    const [dx, dz] = [CCTV.at[0] - CCTV.foot[0], CCTV.at[2] - CCTV.foot[2]];
    // As far behind it as its plate is, and the pole's own half.
    expect(Math.hypot(dx, dz)).toBeCloseTo(0.3035 * CCTV.scale + CCTV.pole, 3);
    // Straight behind where it looks.
    expect(Math.atan2(dx, dz)).toBeCloseTo(CCTV.turn, 5);
  });

  it("never hangs before the recording", () => {
    const stop = lap.stops.findIndex((s) => s.id === "vehicle-counter");
    for (const aspect of [390 / 844, 0.75, 4 / 3, 1.6, 2.37])
      for (const local of READING["vehicle-counter"]) {
        const pose = PATH(globalT(stop, local));
        const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect, 0.1, 1000);
        camera.position.set(...pose.pos);
        camera.lookAt(...pose.look);
        camera.updateMatrixWorld();
        const at = new Vector3(...CCTV.at);
        if (at.clone().applyMatrix4(camera.matrixWorldInverse).z > 0) continue;
        const aside = frameShift(pose.shift, aspect)[0];
        const x = (v: Vector3) => v.project(camera).x + aside;
        const wall = wallAt("vehicle-counter", aspect).corners.map((c) => x(new Vector3(...c)));
        const over = x(at);
        expect(over < Math.min(...wall) - 0.1 || over > Math.max(...wall) + 0.1, `${aspect}: ${over}`).toBe(true);
      }
  });
});
