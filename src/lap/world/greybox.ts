import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
} from "three";
import { circuit, CORNERS, PIT_LANE, TRACK_WIDTH } from "../circuit";
import { LANDMARKS, type Landmark } from "../landmarks";

/* The grey-box world (Phase 2): the circuit and a box per landmark, in greys, with the racing line in the
   signal colour, so the camera path and its pacing can be judged before any art. */

const SIGNAL = 0xd4ff3a;
const grey = (v: number) => new MeshStandardMaterial({ color: new Color(v, v, v), roughness: 0.9, metalness: 0 });

/** Heading about the vertical axis, so an object's local z runs along the track at u. */
const yaw = (u: number) => {
  const t = circuit.tangent(u);
  return Math.atan2(t[0], t[2]);
};

/** A flat strip along the lap from u0 to u1, between two offsets from the centreline, at a height. */
function ribbon(u0: number, u1: number, steps: number, left: (u: number) => number, right: (u: number) => number, y: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = u0 + ((u1 - u0) * i) / steps;
    pos.push(...circuit.at(u, left(u), y), ...circuit.at(u, right(u), y));
    if (i < steps) {
      const a = 2 * i;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); // counter-clockwise seen from above: facing up
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const SHADES: Record<Landmark["kind"], number> = {
  gantry: 0.55,
  finish: 0.55,
  screen: 0.7,
  tower: 0.45,
  bridge: 0.5,
  garage: 0.35,
  paddock: 0.3,
};

export function buildGreybox(): Group {
  const world = new Group();
  world.name = "greybox";

  const half = TRACK_WIDTH / 2;
  const road = new Mesh(ribbon(0, 1, 1600, () => -half, () => half, 0.02), grey(0.12));
  road.name = "road";
  world.add(road);

  // The pit lane, with its entry and exit ramps blending off and back onto the track.
  const ramp = 70 / circuit.length;
  const pitCentre = (u: number) => PIT_LANE.side * smoothstep(PIT_LANE.from - ramp, PIT_LANE.from, u) * (1 - smoothstep(PIT_LANE.to, PIT_LANE.to + ramp, u));
  const pit = new Mesh(ribbon(PIT_LANE.from - ramp, PIT_LANE.to + ramp, 300, (u) => pitCentre(u) - 4, (u) => pitCentre(u) + 4, 0.015), grey(0.1));
  pit.name = "pit-lane";
  world.add(pit);

  // The racing line: the site's thread, a thin glowing strip on the asphalt.
  const lineMat = new MeshStandardMaterial({ color: 0x000000, emissive: SIGNAL, emissiveIntensity: 1, roughness: 1 });
  const line = new Mesh(ribbon(0, 1, 3200, (u) => circuit.line(u) - 0.18, (u) => circuit.line(u) + 0.18, 0.04), lineMat);
  line.name = "racing-line";
  world.add(line);

  // Kerbs: blocks along both edges through every corner, alternating light and dark.
  const step = 2 / circuit.length;
  const spots: { u: number; side: number }[] = [];
  for (const c of CORNERS)
    for (let u = c.u - 15 * step; u <= c.u + 15 * step; u += step) for (const side of [-half - 0.6, half + 0.6]) spots.push({ u, side });
  const kerbs = new InstancedMesh(new BoxGeometry(1.2, 0.1, 1.9), grey(1), spots.length);
  kerbs.name = "kerbs";
  const dummy = new Object3D();
  const light = new Color(0.75, 0.75, 0.75);
  const dark = new Color(0.22, 0.22, 0.22);
  spots.forEach((s, i) => {
    dummy.position.set(...circuit.at(s.u, s.side, 0.05));
    dummy.rotation.set(0, yaw(s.u), 0);
    dummy.updateMatrix();
    kerbs.setMatrixAt(i, dummy.matrix);
    kerbs.setColorAt(i, i % 4 < 2 ? light : dark);
  });
  world.add(kerbs);

  // The ground, wide enough to reach the fog.
  const ground = new Mesh(new PlaneGeometry(3000, 3000), grey(0.02));
  ground.name = "ground";
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(300, 0, -300);
  world.add(ground);

  // A box per landmark, standing at its place and facing along the track.
  const mats = new Map<number, MeshStandardMaterial>();
  LANDMARKS.forEach((l, i) => {
    const shade = SHADES[l.kind];
    if (!mats.has(shade)) mats.set(shade, grey(shade));
    const box = new Mesh(new BoxGeometry(...l.size), mats.get(shade));
    box.name = `landmark:${l.stop}:${i}`;
    box.position.set(...circuit.at(l.u, l.side, l.height + l.size[1] / 2));
    box.rotation.y = yaw(l.u);
    world.add(box);
  });

  const sky = new HemisphereLight(new Color(0.7, 0.7, 0.7), new Color(0.06, 0.06, 0.06), 0.9);
  const sun = new DirectionalLight(new Color(1, 1, 1), 1.4);
  sun.position.set(-300, 400, 200);
  world.add(sky, sun);
  return world;
}
