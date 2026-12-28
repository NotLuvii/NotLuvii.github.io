import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { lap } from "../../content";
import { globalT } from "../chapters";
import { frameFov, frameShift } from "../framing";
import type { Vec3 } from "../keyframes";
import { PATH } from "../path";
import { pitRead, READING } from "../screens";

/* Where a project's recording hangs. It is what there is to read there, so it is as large as the room for it: on a wide
   screen, right of the words, from under the menu down to the part it is about, which stands before it; on a tall
   one across it, over the part. The wall itself stands in the world, behind the car, and is measured so that it is seen
   there: a window of another shape has another wall. */

/** A sector's, or the pit lane's k-th project's. */
export type WallOf = "f1-simulator" | "lap-delta" | "vehicle-counter" | number;
/** `far`: metres off, past the car. `turn`: degrees it is turned from facing the camera, so that it stands in the
    picture and not on it. */
type Hung = { far: number; turn: number };
export const WALLS: Record<WallOf, Hung> = {
  "f1-simulator": { far: 6.4, turn: -5 },
  "lap-delta": { far: 6.2, turn: -6 },
  "vehicle-counter": { far: 6.4, turn: -6 },
  0: { far: 7.6, turn: -7 },
  1: { far: 7.4, turn: -7 },
  2: { far: 7.2, turn: 7 },
};

/** The room for it, as shares of the picture from its top left; between a tall screen and a wide one, the tall one's. */
type Room = { left: number; right: number; top: number; bottom: number };
const BESIDE: Room = { left: 0.36, right: 0.972, top: 0.1, bottom: 0.7 };
const OVER: Room = { left: 0.045, right: 0.955, top: 0.09, bottom: 0.385 };
/** The recordings' shape. */
export const SHAPE = 1.6;

/** `corners`: from the top left, round. `lift`: how far up it is out of the picture. */
export type Wall = { at: Vec3; turned: [number, number, number, number]; wide: number; high: number; lift: number; corners: Vec3[] };

function measure(of: WallOf, aspect: number): Wall {
  const { far, turn } = WALLS[of];
  const [stop, [from, to]] = typeof of === "number" ? (["pit-lane", pitRead(of)] as const) : ([of, READING[of]] as const);
  const pose = PATH(globalT(lap.stops.findIndex((s) => s.id === stop), (from + to) / 2));
  const camera = new PerspectiveCamera(frameFov(pose.fov, aspect), aspect);
  camera.position.set(...pose.pos);
  camera.lookAt(...pose.look);
  camera.rotateZ(MathUtils.degToRad(pose.roll));
  camera.updateMatrixWorld();
  const [aside, up] = frameShift(pose.shift, aspect);
  const half = Math.tan(MathUtils.degToRad(camera.fov / 2)) * far;
  const facing = camera.quaternion.clone().multiply(new Quaternion().setFromEuler(new Euler(0, MathUtils.degToRad(turn), 0)));
  const room = aspect > 1.2 ? BESIDE : OVER;
  // Its middle and its size, in shares of the picture; turned, it takes a little more or less than it would facing it.
  let [x, y, size] = [(room.left + room.right) / 2, (room.top + room.bottom) / 2, room.right - room.left];
  const place = () => {
    const at = new Vector3((2 * x - 1 - aside) * half * aspect, (1 - 2 * y - up) * half, -far).applyMatrix4(camera.matrixWorld);
    const wide = size * 2 * half * aspect;
    const high = wide / SHAPE;
    const corners = ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([u, v]) => new Vector3((u * wide) / 2, (v * high) / 2, 0).applyQuaternion(facing).add(at));
    return { at, wide, high, corners };
  };
  let hung = place();
  for (let i = 0; i < 12; i++) {
    const seen = hung.corners.map((c) => c.clone().project(camera));
    const [xs, ys] = [seen.map((p) => (p.x + aside + 1) / 2), seen.map((p) => (1 - p.y - up) / 2)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    size *= Math.min((room.right - room.left) / (right - left), (room.bottom - room.top) / (bottom - top));
    x += (room.left + room.right - left - right) / 2;
    // Under the menu, whatever is left below it.
    y += room.top - top;
    hung = place();
  }
  const vec = (v: Vector3): Vec3 => [v.x, v.y, v.z];
  return { at: vec(hung.at), turned: facing.toArray() as Wall["turned"], wide: hung.wide, high: hung.high, lift: 2.2 * half, corners: hung.corners.map(vec) };
}

const made = new Map<string, Wall>();
/** The wall of a project, for a window of `aspect`. */
export function wallAt(of: WallOf, aspect: number): Wall {
  const shape = Math.round(aspect * 200) / 200;
  const key = `${of} ${shape}`;
  let wall = made.get(key);
  if (!wall) {
    if (made.size > 60) made.clear();
    made.set(key, (wall = measure(of, shape)));
  }
  return wall;
}
