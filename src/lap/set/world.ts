import { Color, Fog, Group, type Object3D, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from "three";
import { lap } from "../../content";
import { chapterAt, screensAt, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";
import { passageAt } from "../look/passage";
import { isLight, type Tier } from "../tier";
import { buildSet, type SetProps } from "./build";
import { buildCar, type Car } from "./car";
import { partsAt } from "./choreography";
import { buildDust } from "./dust";
import { buildFloor, type Floor } from "./floor";
import { buildHaze } from "./haze";
import { createLaunch, heard, type Launch } from "./launch";
import { buildRig, createStudios } from "./rig";
import { carAt, LOOKS } from "./sets";

/* The lap's world: one stage, set seven ways. The haze, the floor, the lamps, the dust and the car are
   always there and only change; what else stands on a set is shown while its chapter plays. */

export type World = {
  group: Group;
  /** Sets the stage for lap progress t, `time` seconds on the ambient clock, seen from `camera`. `still`: the
      clock stands, so what runs in time (the launch) follows the scroll. `scroll`: the lap progress the
      scroll asks for, which the camera follows. `there`: the scene is in, so the finish may play. `raised`: parts the pointer holds up, 0–1 each. */
  set(t: number, time: number, camera: Vec3, o: { still: boolean; scroll: number; there?: boolean; raised?: Record<string, number> }): void;
  /** The finish: its lamps, and the car's launch. */
  readonly launch: Launch;
  /** The floor's mirror, just before the scene draws. */
  before(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void;
  /** The car's model has come, with its shadow. It shows once `ready` has compiled its shaders. */
  car(model: Object3D, shadow: Texture | undefined, ready: (o: Object3D) => Promise<void>): Promise<void>;
  /** The vehicle counter's camera has, the same way. */
  camera(model: Object3D, ready: (o: Object3D) => Promise<void>): Promise<void>;
  /** The asphalt's grain has. */
  dress(maps: Parameters<Floor["dress"]>[0]): void;
  resize(width: number, height: number): void;
  retier(tier: Tier): void;
  /** Draws every set once more than it shows, so their shaders are known before their chapters come. */
  all(show: boolean): void;
  /** Makes one more set's reflections ahead of its chapter: false when all are made. */
  ahead(): boolean;
  /** After a lost GPU context: the studios' reflections are made again. */
  refresh(): void;
  /** What is on show (for the tests). */
  state(): { stop: StopId; car: boolean; open: number; apart: string[]; studios: number; mirror: number };
  /** A car part's middle, in the world. */
  part(name: string): Vec3 | null;
};

/** How much of the lamps and the studio is left on the car while the light between two chapters is at its
    height: it passes as a silhouette, and what it reflects can change unseen. */
const SHADE = 0.05;
const REST = createLaunch().still(0);
const FINISH = lap.stops.length - 1;

const ids = lap.stops.map((s) => s.id) as StopId[];
/** A wheel's radius, for how far it turns as the car rolls. */
const WHEEL = 0.33;

export function buildWorld(tier: Tier, renderer: WebGLRenderer, scene: Scene): World {
  const group = new Group();
  group.name = "world";
  const haze = buildHaze();
  const floor = buildFloor(tier);
  const rig = buildRig();
  const dust = buildDust(isLight(tier) ? 160 : 420);
  group.add(haze.mesh, floor.mesh, rig.group, dust.points);
  const sets = new Map<StopId, SetProps>(ids.map((id) => [id, buildSet(id, tier)]));
  for (const [id, s] of sets) {
    s.group.name = `set:${id}`;
    s.group.visible = false;
    group.add(s.group);
  }
  const studios = createStudios(renderer, isLight(tier) ? 128 : 256);
  const fog = new Fog(0, 8, 30);
  scene.fog = fog;
  const background = scene.background as Color;

  let car: Car | undefined;
  let showing: StopId = "grid";
  let open = 0;
  let apart: string[] = [];
  const finish = createLaunch();
  let launch = REST;
  let clock = NaN;
  let started = NaN;
  let light = false;

  return {
    group,
    get launch() {
      return launch;
    },
    set(t, time, camera, { still, scroll, there = true, raised = {} }) {
      const { index, local } = chapterAt(t);
      const id = ids[index];
      if (Number.isNaN(started)) started = time;
      if (id !== showing) sets.get(showing)!.group.visible = false;
      showing = id;
      const set = sets.get(id)!;
      set.group.visible = true;
      const look = LOOKS[id];
      const dt = Number.isNaN(clock) ? 0 : Math.max(0, time - clock);
      clock = time;
      const into = heard(screensAt(t, FINISH), screensAt(scroll, FINISH));
      launch = still ? finish.still(into) : finish.step(into, dt, there);
      // At the finish each column of lamps lights the set a little more, and lights out leaves it dim.
      const lit = index === FINISH ? 0.16 + 0.168 * launch.lit : 1;
      const flood = passageAt(t).flood;
      const seen = 1 - (1 - SHADE) * flood;
      haze.set(index === FINISH ? { ...look.haze, glow: look.haze.glow.map((c) => c * lit) as unknown as Vec3 } : look.haze, time, camera);
      floor.set(look.floor);
      rig.set(look.rig, seen, lit);
      scene.environment = studios.of(look.studio);
      scene.environmentIntensity = look.shine * seen;
      fog.color.setRGB(...look.haze.haze);
      [fog.near, fog.far] = look.fog;
      background.setRGB(...look.haze.haze);
      light = look.ink === "dark";
      dust.set({ ...look.dust, time, camera, height: renderer.domElement.height });
      set.update(local, time, time - started, launch.lit);
      set.trails?.set({ color: look.hue, head: Math.min(1, 0.25 + local * 1.4), time, power: look.trails });
      if (car) {
        const p = carAt(id, local, time, launch);
        const moved = partsAt(t);
        for (const [part, k] of Object.entries(raised)) {
          const p = moved[part] ?? { at: [0, 0, 0], turn: [0, 0, 0] };
          moved[part] = { ...p, at: [p.at[0], p.at[1] + 0.2 * k, p.at[2]] };
        }
        open = p.open;
        apart = Object.keys(moved);
        car.set({ at: p.at, turn: p.turn, open: p.open, apart: moved, squat: p.squat, scan: p.scan, roll: p.drive / WHEEL, hue: id === "paddock" ? LOOKS.grid.hue : look.hue, heat: p.heat, lamp: p.lamp });
        // Its shadow lies under it, and thins as its floor comes away.
        const spot = floor.mesh.userData.car as number[];
        [spot[0], spot[1], spot[2], spot[3]] = [p.at[0], p.at[2], p.turn, (light ? 0.75 : 0.95) * (1 - 0.45 * p.open)];
      }
    },
    before(r, s, c) {
      if (LOOKS[showing].floor.shine > 0) floor.reflect(r, s, c, [dust.points]);
    },
    async car(model, shadow, ready) {
      const built = buildCar(model);
      built.group.visible = false;
      group.add(built.group);
      await ready(built.group);
      built.group.visible = true;
      car = built;
      if (shadow) (floor.mesh.userData.shadow as (t: Texture) => void)(shadow);
    },
    async camera(model, ready) {
      const mount = group.getObjectByName("camera-mount");
      model.scale.setScalar(1.55);
      model.rotation.set(0.3, 2.75, 0, "YXZ");
      model.visible = false;
      mount?.add(model);
      await ready(model);
      model.visible = true;
    },
    dress: floor.dress,
    resize: (w, h) => floor.resize(w, h),
    retier: floor.retier,
    all(show) {
      for (const [id, s] of sets) s.group.visible = show || id === showing;
    },
    ahead: () => studios.next(ids.map((id) => LOOKS[id].studio)),
    refresh: () => studios.clear(),
    state: () => ({ stop: showing, car: !!car, open, apart, studios: studios.count(), mirror: floor.width() }),
    part(name) {
      if (!car) return null;
      const v = car.where(name);
      return [v.x, v.y, v.z];
    },
  };
}
