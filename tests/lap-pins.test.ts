import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { lap, more } from "../src/content";
import { globalT } from "../src/lap/chapters";
import { garageSlot } from "../src/lap/garages";
import { LANDMARKS } from "../src/lap/landmarks";
import { PATH } from "../src/lap/path";
import { PIN_ANCHORS, toScreen } from "../src/lap/pins";
import { place } from "../src/lap/world/placement";

const stops = lap.stops.map((s) => s.id);
const garages = LANDMARKS.filter((l) => l.kind === "garage");

describe("the garages' pins", () => {
  // A camera at the origin looking down −z, 90° fov, 1000 × 500.
  const cam = new PerspectiveCamera(90, 2, 0.1, 100);
  cam.updateMatrixWorld();

  it("puts a point straight ahead at the centre, and one behind out of view", () => {
    expect(toScreen([0, 0, -10], cam, 1000, 500)).toMatchObject({ x: 500, y: 250, front: true, inside: true });
    expect(toScreen([0, 0, 10], cam, 1000, 500).front).toBe(false);
    expect(toScreen([0, 0, 10], cam, 1000, 500).inside).toBe(false);
    expect(toScreen([50, 0, -10], cam, 1000, 500).inside).toBe(false);
    // Up is up: a point above the axis lands above the middle.
    expect(toScreen([0, 2, -10], cam, 1000, 500).y).toBeLessThan(250);
  });

  it("hangs each pin over the right half of its garage's opening, clear of the text on the left", () => {
    expect(PIN_ANCHORS.map((a) => a.name)).toEqual(more.map((p) => p.title));
    garages.forEach((g, i) => {
      const a = PIN_ANCHORS[i].at;
      const { position } = place(g, "reader");
      const pose = PATH(globalT(stops.indexOf("pit-lane"), garageSlot(i, garages.length)));
      // On the open front (7 m from the middle, toward the camera that reads it), 5 m to the reader's right,
      // above the roof.
      expect(Math.hypot(a[0] - position[0], a[2] - position[2]), g.label).toBeCloseTo(Math.hypot(5, 7), 1);
      expect(Math.hypot(a[0] - pose.pos[0], a[2] - pose.pos[2]), g.label).toBeLessThan(Math.hypot(position[0] - pose.pos[0], position[2] - pose.pos[2]));
      expect(a[1], g.label).toBeGreaterThan(6);
      // From the camera stopped at that garage: in view, right of the frame's middle, low enough to clear the HUD.
      const camera = new PerspectiveCamera(pose.fov, 16 / 10, 0.1, 2000);
      camera.position.set(...pose.pos);
      camera.lookAt(...pose.look);
      camera.rotateZ(MathUtils.degToRad(pose.roll));
      camera.updateMatrixWorld();
      const s = toScreen(a, camera, 1600, 1000);
      expect(s.front && s.inside, `${g.label} ${JSON.stringify(s)}`).toBe(true);
      expect(s.x, g.label).toBeGreaterThan(1600 * 0.6);
      expect(new Vector3(...a).project(camera).y, g.label).toBeLessThan(0.7);
    });
  });
});
