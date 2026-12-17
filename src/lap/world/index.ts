import { Box3, BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, type Object3D, type Points, type ShaderMaterial, Sphere } from "three";
import type { Vec3 } from "../keyframes";
import type { Grade } from "../look/grade";
import { kmh } from "../hud";
import { circuit } from "../circuit";
import { LANDMARKS } from "../landmarks";
import { PATH } from "../path";
import { TIERS, type Tier } from "../tier";
import { buildMist, followMist, moodMist } from "./air";
import { buildDressing, layout } from "./dressing";
import { buildLine, setPulse } from "./line";
import { nearestHeads, surfaceUniforms, type SurfaceUniforms } from "./reflections";
import { buildSky, buildSurface, FOG, yaw } from "./surface";
import { buildTrace } from "./trace";

/* The lap's world: the circuit's surface, the night sky, the racing line, the speed trace and a box per
   landmark (each replaced by its prop when the props load). The camera's place moves with the scroll; the
   chapter's mood sets its lamps and its air, and the air moves with the ambient clock. */

export type World = {
  group: Group;
  /** The night sky's dome: its colours follow the chapter's grade. */
  sky: Mesh;
  /** Move everything that follows the reader to lap progress t (lap progress per second: velocity). */
  update(t: number, velocity: number): void;
  /** Start the speed trace afresh at lap progress t (after a jump). */
  reset(t: number): void;
  /** Hide what the fog hides from a camera at this position (trackside neighbourhoods, photo boards,
      props), and show the rest: past the fog's far edge, drawing costs and shows nothing. */
  cull(camera: Vec3): void;
  trace(): { head: number; drawn: number; pen: number };
  /** Set the world to a chapter's mood (its lamps, its air) at a time on the ambient clock, in seconds. */
  mood(g: Grade, time: number): void;
  /** What the wet track reflects: the floodlights nearest the camera (kept up to date as it moves), their
      colour and the track's wetness, for the surfaces chunk; and every floodlight head. */
  surfaces: { uniforms: SurfaceUniforms; readonly heads: readonly Vec3[] };
  /** Surfaces that take a photo each, all mapped as glTF maps them (v = 0 at the picture's top): the
      twelve hoarding boards, and the paddock's three walls, left to right, once its prop has loaded. */
  slots: { hoardings: Mesh[]; readonly walls: Mesh[] };
};

/** The dust's opacity per unit of the mood's dust: the grid's 0.5 gives Phase 3's 0.55. */
const DUST_OPACITY = 1.1;

export function buildWorld(tier: Tier): World {
  const group = new Group();
  group.name = "world";
  group.add(buildSurface());

  const dressing = buildDressing(layout(TIERS[tier].density));
  group.add(dressing.group);

  const sky = buildSky();
  group.add(sky);
  const stars = sky.getObjectByName("stars") as Points;

  const mist = buildMist();
  group.add(mist);

  const surfaces = { uniforms: surfaceUniforms(), heads: dressing.heads };
  const follow = (pos: Vec3) => {
    sky.position.set(...pos);
    followMist(mist, pos);
    nearestHeads(dressing.heads, pos, surfaces.uniforms.uLamps.value);
  };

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

  // The props arrive after the first frame: their reach is measured once, when they're in.
  let props: { prop: Object3D; reach: Sphere }[] = [];
  let children = -1;
  function cull(camera: Vec3) {
    dressing.update(camera);
    if (group.children.length !== children) {
      children = group.children.length;
      props = group.children.filter((o) => o.name.startsWith("prop:")).map((prop) => ({ prop, reach: new Box3().setFromObject(prop).getBoundingSphere(new Sphere()) }));
    }
    for (const { prop, reach } of props) {
      const c = reach.center;
      prop.visible = Math.hypot(c.x - camera[0], c.y - camera[1], c.z - camera[2]) - reach.radius < FOG.far;
    }
  }

  let fallen = NaN;
  let fallenAt = 0;
  return {
    group,
    sky,
    update(t, velocity) {
      const { pos } = PATH(t);
      follow(pos);
      setPulse(line, t);
      trace.update(t, kmh(velocity));
      cull(pos);
    },
    reset(t) {
      const { pos } = PATH(t);
      follow(pos);
      setPulse(line, t);
      trace.reset(t);
      cull(pos);
    },
    cull,
    trace: () => trace.state(),
    mood(g, time) {
      const { heads, pools } = dressing.lamps;
      heads.emissive.setRGB(...g.lamp);
      pools.color.setRGB(...g.lamp);
      heads.userData.uniforms.uTime.value = time;
      pools.userData.uniforms.uTime.value = time;
      for (const u of [(sky.material as ShaderMaterial).uniforms, (stars.material as ShaderMaterial).uniforms]) {
        u.uTime.value = time;
        u.uClouds.value = g.air.clouds;
      }
      const dust = dressing.dust;
      dust.color.setRGB(...g.lamp);
      dust.opacity = Math.min(1, DUST_OPACITY * g.air.dust);
      dust.userData.uniforms.uTime.value = time;
      // How far the drizzle has fallen: each frame adds that frame's fall, so a chapter change alters the pace,
      // never the place (the first mood starts it as if the chapter had always been this one).
      fallen = Number.isNaN(fallen) ? g.air.fall * time : fallen + g.air.fall * Math.max(0, time - fallenAt);
      fallenAt = time;
      dust.userData.uniforms.uFallen.value = fallen;
      moodMist(mist, { mist: g.air.mist, fog: g.fog.color, far: g.fog.far, lamp: g.lamp, time });
      surfaces.uniforms.uLampColor.value.setRGB(...g.lamp);
      surfaces.uniforms.uWet.value = g.air.wet;
    },
    surfaces,
    slots: {
      hoardings: dressing.photoBoards,
      get walls() {
        const paddock = group.children.find((o) => o.name.startsWith("prop:paddock:"));
        const walls: Mesh[] = [];
        paddock?.traverse((o) => o instanceof Mesh && /^paddock-wall-\d+$/.test(o.name) && walls.push(o));
        return walls.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
      },
    },
  };
}
