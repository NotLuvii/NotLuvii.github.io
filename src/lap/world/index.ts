import { BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial } from "three";
import { kmh } from "../hud";
import { circuit } from "../circuit";
import { LANDMARKS } from "../landmarks";
import { PATH } from "../path";
import { TIERS, type Tier } from "../tier";
import { buildDressing, layout } from "./dressing";
import { buildLine, setPulse } from "./line";
import { buildSky, buildSurface, HORIZON, yaw } from "./surface";
import { buildTrace } from "./trace";

/* The lap's world: the circuit's surface, the night sky, the racing line, the speed trace and a box per
   landmark (each replaced by its prop when the props load). Everything in it moves with the scroll, never
   with time. */

export type World = {
  group: Group;
  /** The colour the far distance fades into (the fog's colour). */
  horizon: Color;
  /** Move everything that follows the reader to lap progress t (lap progress per second: velocity). */
  update(t: number, velocity: number): void;
  /** Start the speed trace afresh at lap progress t (after a jump). */
  reset(t: number): void;
  trace(): { head: number; drawn: number; pen: number };
  /** Surfaces that later steps put photos on. */
  slots: { hoardings: Mesh[]; walls: Mesh[] };
};

export function buildWorld(tier: Tier): World {
  const group = new Group();
  group.name = "world";
  group.add(buildSurface());

  const dressing = buildDressing(layout(TIERS[tier].density));
  group.add(dressing.group);

  const sky = buildSky();
  group.add(sky);

  const line = buildLine();
  group.add(line);

  const trace = buildTrace();
  group.add(trace.mesh);

  // A box per landmark, standing at its place and facing along the track, until its prop arrives.
  const boxMaterial = new MeshStandardMaterial({ color: new Color("#3a3c40"), roughness: 0.9, metalness: 0 });
  LANDMARKS.forEach((l, i) => {
    const box = new Mesh(new BoxGeometry(...l.size), boxMaterial);
    box.name = `landmark:${l.stop}:${i}`;
    box.position.set(...circuit.at(l.u, l.side, l.height + l.size[1] / 2));
    box.rotation.y = yaw(l.u);
    group.add(box);
  });

  const skyLight = new HemisphereLight(new Color("#6b7590"), new Color("#0b0d0c"), 1.1);
  const moon = new DirectionalLight(new Color("#9fb3ff"), 0.6);
  moon.position.set(-300, 400, 200);
  group.add(skyLight, moon);

  return {
    group,
    horizon: HORIZON.clone(),
    update(t, velocity) {
      const { pos } = PATH(t);
      sky.position.set(...pos);
      setPulse(line, t);
      trace.update(t, kmh(velocity));
      dressing.update(pos);
    },
    reset(t) {
      const { pos } = PATH(t);
      sky.position.set(...pos);
      setPulse(line, t);
      trace.reset(t);
      dressing.update(pos);
    },
    trace: () => trace.state(),
    slots: { hoardings: dressing.photoBoards, walls: [] },
  };
}
