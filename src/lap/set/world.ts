import { type BufferAttribute, Color, Fog, Group, Matrix4, Mesh, MeshStandardMaterial, type Object3D, type PerspectiveCamera, Quaternion, type Scene, type Texture, Vector3, type WebGLRenderer } from "three";
import { lap } from "../../content";
import { chapterAt, screensAt, SPANS, type StopId } from "../chapters";
import type { Vec3 } from "../keyframes";
import { type Plume, plumesOf, type Recording } from "../look/haze";
import { catchAt, isAfloat, isStay, LEAP, passageAt, pastLine, plotAt, runAt, touchAt } from "../look/passage";
import { createSmokeDrift, type SmokeFrame } from "../look/smoke";
import { rng } from "../random";
import { isLight, type Tier } from "../tier";
import { AIR, dissolve } from "./air";
import { buildGate, buildSet, CCTV, type SetProps } from "./build";
import { buildCar, type Car, type Nudged, type Place } from "./car";
import { createDeal } from "./deal";
import { buildDust } from "./dust";
import { buildFloor, type Floor } from "./floor";
import { type FlowLook, LINES } from "./flow";
import { createLaunch, heard, type Launch } from "./launch";
import { hang, MIDDLE, overName, roam, roomFor, steer } from "./hover";
import { bounced, createBounce } from "./bounce";
import { createLanding, type Landing } from "./landing";
import { createNudges, TO_SKILLS, TO_WORDS } from "./nudge";
import type { Places } from "./places";
import { buildRacingLine } from "./racing-line";
import { buildRig, createStudios } from "./rig";
import { projectAt } from "../projects";
import { carAt, laneLook, LOOKS, mixLook, PIT_LOOKS, type SetLook } from "./sets";
import { buildRoom, ROOM } from "./room";
import { buildStream } from "./stream";
import { buildThrough } from "./through";
import { SHAPE } from "./wall";
import { createWake, windFor } from "./wake";

/* The lap's world: seven sets, one ahead of the other or one below. The car stays at the middle and they go by
   it (look/passage.ts). The floor, the lamps, the dust and the car are always there and only change;
   what else stands on a set comes and goes with it. */

export type World = {
  group: Group;
  /** Sets the stage for lap progress t, `time` seconds on the ambient clock, seen from `camera`. `still`: the
      clock stands, so what runs in time (the launch) follows the scroll. `scroll`: the lap progress the
      scroll asks for, which the camera follows. `there`: the scene is in, so the finish may play. `raised`: parts the pointer holds up, 0–1 each.
      `pointer`: where the pointer is in the picture (0–1 each way, up being up; null: nowhere), and what the picture was last seen by.
      `focus`: how far off what is looked at is, in metres: the car floats less, close up.
      `shift`: how far the picture stands aside for words at its left (framing.ts). */
  set(t: number, time: number, camera: Vec3, o: { still: boolean; scroll: number; there?: boolean; cut?: boolean; raised?: Record<string, number>; face?: Vec3; shift?: number; focus?: number; pointer?: { at: readonly [number, number] | null; by: PerspectiveCamera } }): void;
  /** The finish: its lamps, and the car's launch. */
  readonly launch: Launch;
  /** The car coming down on the road to the finish. */
  readonly landing: Landing;
  /** The car still bounces from a fall, without any more scrolling. */
  readonly bounces: boolean;
  /** Something the pointer has pushed is still on its way back. */
  readonly pushed: boolean;
  /** The hot air behind the car, as it was last set. */
  readonly haze: readonly Plume[];
  /** The recording that hangs in the set, while there is one (look/haze.ts). */
  readonly reading: Recording | undefined;
  /** The smoke round it, as it was last set; none where there is none to see. */
  readonly smoke: SmokeFrame | undefined;
  /** The floor's mirror, just before the scene draws. */
  before(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void;
  /** The car's model has come, with its shadow. It shows once `ready` has compiled its shaders. */
  car(model: Object3D, shadow: Texture | undefined, ready: (o: Object3D) => Promise<void>): Promise<void>;
  /** The vehicle counter's camera has, the same way. */
  camera(model: Object3D, ready: (o: Object3D) => Promise<void>): Promise<void>;
  /** What is round the car for each project has, the same way. */
  places(built: Places, ready: (o: Object3D) => Promise<void>): Promise<void>;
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
  state(): { stop: StopId; car: boolean; open: number; apart: string[]; studios: number; mirror: number; place: string | undefined };
  /** A car part's middle, in the world. */
  part(name: string): Vec3 | null;
};

const REST = createLaunch().still(0);
const FINISH = lap.stops.length - 1;
const LANE = lap.stops.findIndex((s) => s.id === "pit-lane");
/** How long one project in the pit lane takes to give its light over to the next (s). */
const CHANGE = 0.5;

const ids = lap.stops.map((s) => s.id) as StopId[];
/** How far a set stands out towards the camera from its middle, in metres. */
const BEHIND = 4;
/** And with a project's particles round it. */
const PLACE = 24;
/** How much of a push the whole car takes, which is heavier than any of its parts. */
const WHOLE = 0.6;
/** A wheel's radius, for how far it turns as the car rolls. */
const WHEEL = 0.33;

/** Tilts the security camera's head down on its joint, and leaves its arm level against the pole. The model is one
    mesh of many separate pieces, so it is drawn as two: the pieces wholly above the joint, and the rest. */
function lookDown(model: Object3D): void {
  model.updateMatrixWorld(true);
  const from = model.matrixWorld.clone().invert();
  const whole: Mesh[] = [];
  model.traverse((o) => o instanceof Mesh && whole.push(o));
  const joint = new Vector3(...CCTV.joint);
  const p = new Vector3();
  for (const mesh of whole) {
    const { index, attributes } = mesh.geometry;
    if (!index) continue;
    const to = from.clone().multiply(mesh.matrixWorld);
    const position = attributes.position as BufferAttribute;
    // Vertices in the same place are one; then what is joined by triangles is one piece, known by its lowest point.
    const places = new Map<string, number>();
    const low: number[] = [];
    const at = Array.from({ length: position.count }, (_, v) => {
      p.fromBufferAttribute(position, v);
      const key = `${p.x},${p.y},${p.z}`;
      if (!places.has(key)) low[places.size] = p.applyMatrix4(to).y;
      return places.get(key) ?? (places.set(key, places.size), places.size - 1);
    });
    const parent = low.map((_, i) => i);
    const piece = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    for (let i = 0; i < index.count; i += 3)
      for (const k of [1, 2]) {
        const [a, b] = [piece(at[index.getX(i)]), piece(at[index.getX(i + k)])];
        if (a !== b) {
          parent[b] = a;
          low[a] = Math.min(low[a], low[b]);
        }
      }
    const parts: [arm: number[], head: number[]] = [[], []];
    for (let i = 0; i < index.count; i++) parts[low[piece(at[index.getX(i)])] > joint.y - 0.005 ? 1 : 0].push(index.getX(i));
    const [arm, head] = parts.map((list) => {
      const geometry = mesh.geometry.clone();
      geometry.setIndex(list);
      const m = new Mesh(geometry, mesh.material);
      to.decompose(m.position, m.quaternion, m.scale);
      return m;
    });
    const nod = new Group();
    nod.position.copy(joint);
    nod.rotation.x = CCTV.down;
    head.position.sub(joint);
    nod.add(head);
    mesh.removeFromParent();
    model.add(arm, nod);
  }
}

export function buildWorld(tier: Tier, renderer: WebGLRenderer, scene: Scene): World {
  const group = new Group();
  group.name = "world";
  const floor = buildFloor(tier);
  const rig = buildRig();
  const dust = buildDust(isLight(tier));
  const stream = buildStream(isLight(tier) ? 30 : 50);
  const racing = buildRacingLine(isLight(tier));
  const gate = buildGate(isLight(tier));
  void document.fonts?.load(`800 40px "Archivo Variable"`).then(gate.paint);
  group.add(floor.mesh, rig.group, dust.group, stream.mesh, racing.mesh, gate.group);
  const sets = new Map<StopId, SetProps>(ids.map((id) => [id, buildSet(id, isLight(tier))]));
  for (const [id, s] of sets) {
    s.group.name = `set:${id}`;
    s.group.visible = false;
    group.add(s.group);
  }
  const room = buildRoom();
  group.add(room.mesh);
  const throughs = ids.flatMap((id, i) => (isStay(id) ? [[i, buildThrough(i)] as const] : []));
  for (const [, w] of throughs) group.add(w.mesh);
  let wide = true;
  let aspect = 1.6;
  const studios = createStudios(renderer, isLight(tier) ? 128 : 256);
  const fog = new Fog(0, 8, 30);
  scene.fog = fog;
  (scene.background as Color).set(0);

  let car: Car | undefined;
  let places: Places | undefined;
  let showing: StopId = "grid";
  let open = 0;
  let apart: string[] = [];
  const finish = createLaunch();
  let launch = REST;
  const bounces = createBounce();
  let bounce = bounces.still();
  const landings = createLanding();
  let landing = landings.still(undefined, 0);
  // How many lines the car has is another number on every visit, and in every section.
  const deal = createDeal(LINES);
  const wake = createWake();
  /** With time held still, the same ones each time. */
  const dealt = new Map<StopId, Float32Array>();
  const stillLines = (id: StopId) => dealt.get(id) ?? (dealt.set(id, createDeal(LINES, rng(11 + 7 * ids.indexOf(id))).lit), dealt.get(id)!);
  let clock = NaN;
  /** Which of the pit lane's projects lights it: between two while it changes. */
  let lane = 0;
  let started = NaN;
  let look: SetLook = LOOKS.grid;
  let shown: StopId[] = [];
  // What the pointer pushes in the paddock, where nothing holds the car or, once it is open, its parts.
  const nudges = createNudges();
  const [seenAt, right, upward, into1, quarter] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Quaternion()];
  const push = (free: number, pointer: { at: readonly [number, number] | null; by: PerspectiveCamera } | undefined, dt: number) => {
    if (!car || !pointer || free <= 0) return nudges.still();
    const where = (p: Vector3): [number, number] | null => {
      p.project(pointer.by);
      return p.z < 1 ? [(p.x + 1) / 2, (p.y + 1) / 2] : null;
    };
    nudges.step(pointer.at, aspect, dt, [
      ["car", where(car.group.localToWorld(seenAt.copy(MIDDLE))), free * (1 - open) * WHOLE],
      ...(open > 0 ? car.parts.map((name) => [name, where(car!.where(name, seenAt)), free * open] as const) : []),
    ]);
    pointer.by.matrixWorld.extractBasis(right, upward, into1);
  };
  /** How far the words stand at the left of the picture only, 0–1, and not all round it as the skills do. */
  let guards = 0;
  const nudged = (name: string): Nudged | undefined => {
    const n = nudges.of(name);
    const across = n.at[0] * (!wide ? 1 : n.at[0] < 0 ? TO_WORDS : TO_SKILLS + (1 - TO_SKILLS) * guards);
    if (!nudges.busy || !(n.at[0] || n.at[1] || n.turn[0] || n.turn[1] || n.turn[2])) return undefined;
    const turn = new Quaternion().setFromAxisAngle(right, n.turn[0]);
    turn.multiply(quarter.setFromAxisAngle(upward, n.turn[1])).multiply(quarter.setFromAxisAngle(into1, n.turn[2]));
    return { at: new Vector3().addScaledVector(right, across).addScaledVector(upward, n.at[1]), turn };
  };
  let haze: Plume[] = [];
  const air_ = createSmokeDrift();
  let smoke: SmokeFrame | undefined;
  const screens = new Map(ids.map((id) => [id, group.getObjectByName(`screen:${id}`)] as const));
  const clear = { to: new Matrix4(), half: [0.5 * SHAPE, 0.5] as const };
  let reading: Recording | undefined;

  return {
    group,
    get launch() {
      return launch;
    },
    get landing() {
      return landing;
    },
    get bounces() {
      return bounce.busy;
    },
    get pushed() {
      return nudges.busy;
    },
    get haze() {
      return haze;
    },
    get reading() {
      return reading;
    },
    get smoke() {
      return smoke;
    },
    set(t, time, camera, { still, scroll, there = true, cut = false, raised = {}, face = [0, 0, 0], shift = 0, focus = Infinity, pointer }) {
      const { index, local } = chapterAt(t);
      const id = ids[index];
      if (Number.isNaN(started)) started = time;
      if (id !== showing) deal.again();
      showing = id;
      const way = passageAt(t);
      const run = runAt(t);
      const dt = Number.isNaN(clock) ? 0 : Math.max(0, time - clock);
      clock = time;
      // The pit lane's projects have a look each, which changes in time, as the camera swings.
      const project = index < LANE ? 0 : index > LANE ? PIT_LOOKS.length - 1 : projectAt(local);
      lane += still || cut ? project - lane : Math.min(dt / CHANGE, Math.max(-dt / CHANGE, project - lane));
      const lookOf = (stop: StopId) => (stop === "pit-lane" ? laneLook(lane) : LOOKS[stop]);
      look = way.from === way.to ? lookOf(id) : mixLook(lookOf(way.from), lookOf(way.to), way.turn);
      const into = heard(screensAt(t, FINISH), screensAt(scroll, FINISH));
      launch = still ? finish.still(into) : finish.step(into, dt, there);
      // At the finish each column of lamps lights the set a little more, and lights out leaves it dim.
      // On the way there and back the light goes with the colour, so that nothing jumps on the line.
      const touch = touchAt(t);
      landing = still ? landings.still(touch.line, touch.x) : landings.step(touch.line, touch.x, dt, cut);
      bounce = still ? bounces.still() : bounces.step(catchAt(t), dt, cut);
      const past = pastLine(t);
      const finishing = way.from !== way.to && way.to === ids[FINISH] ? way.turn : index === FINISH ? 1 : 0;
      const lit = 1 + (0.16 + 0.168 * launch.lit - 1) * finishing;
      const seen = way.shade;
      const hues = [lookOf(way.from).hue, lookOf(way.to).hue] as const;
      floor.set(look.floor, run + plotAt(t), {
        ground: way.ground,
        hole: way.hole,
        y: way.floor,
        // The hole's edge glows in the colour it falls into.
        rim: hues[1],
      });
      // Over the camera, the car is seen from under: the light of the road is on its floor.
      const under = Math.min(1, way.lift / 0.4);
      rig.set(under > 0 ? { ...look.rig, trail: { ...look.rig.trail, at: [0, 0.12, 0.9], power: look.rig.trail.power + 13 * under } } : look.rig, Math.max(seen, 0.6 * under), lit);
      scene.environment = studios.of(look.studio);
      scene.environmentIntensity = look.shine * seen;
      [fog.near, fog.far] = look.fog;
      AIR.uAir.value.set(...look.fog);
      // The paddock's white comes up from below as the car falls into it, all of it by the line, where the dark
      // words come in; and it goes all at once as it drives out.
      const rising = way.falls && LOOKS[way.to].white > 0;
      room.set({ white: rising ? 1 : look.white, up: rising ? Math.min(1, Math.max(0, (past + 0.22) / 0.24)) : 1, light: 0.3 + 0.7 * seen, camera });
      fog.color.setRGB(...ROOM).multiplyScalar(look.white);
      AIR.uAirColor.value.copy(fog.color);
      for (const gone of shown) if (!way.sets.some((s) => s.id === gone)) sets.get(gone)!.group.visible = false;
      shown = way.sets.map((s) => s.id);
      let heat = 0;
      let hush = 0;
      let head = 0;
      let quiet = 0;
      for (const { id: which, y, z } of way.sets) {
        const set = sets.get(which)!;
        // One the fog hides whole isn't drawn (nor in the wet floor, which draws everything twice).
        set.group.visible = Math.hypot(camera[0], y, camera[2] - z) < look.fog[1] + (places ? PLACE : BEHIND);
        set.group.position.set(0, y, z);
        const into = screensAt(t, ids.indexOf(which));
        const left = SPANS[which] - into;
        const at = Math.min(1, Math.max(0, into / SPANS[which]));
        const moment = { local: at, into, left, time, started: time - started, lit: launch.lit, aspect };
        set.update(moment);
        if (which === id) [head, heat, hush, quiet] = [set.head?.(moment) ?? 0, set.heat?.(moment) ?? 0, set.hush?.(moment) ?? 0, set.quiet?.(moment) ?? 0];
      }
      stream.set({ from: hues[0], to: hues[1], turn: way.turn, speed: way.flood, run, ...(way.falls ? { fall: way.sets[0].y } : {}) });
      for (const [i, w] of throughs) w.set(screensAt(t, i), ...hues, time);
      gate.set({ z: way.gate, solid: way.solid, to: way.to, turn: way.turn, from: hues[0], hue: hues[1], time });
      // The air round the car, which its lines go by.
      const turned = steer(face[0], camera) * (1 - way.flood) * Math.max(0, 1 - launch.gone);
      const air = windFor({ falls: way.falls, flood: way.flood, climb: way.climb + bounce.v / 3, steer: turned, speed: launch.speed });
      const wind = still || cut ? wake.put(air) : wake.step(air, dt);
      deal.step(dt);
      const hueOf = (stop: StopId) => lookOf(stop === "paddock" ? "grid" : stop).hue;
      // In the paddock its line is the grid's red again.
      const line = hueOf(way.from).map((c, i) => c + (hueOf(way.to)[i] - c) * way.turn) as unknown as Vec3;
      const words = 1 - Math.min(1, way.flood * 4);
      // The words are at the left where the car is at the right, and else along the foot.
      const beside = Math.min(1, Math.max(0, shift / 0.2));
      // Off the grid the line hangs down from the road the car was on; where there was none, it only trails.
      const falling = way.falls && past < 0 && !isAfloat(way.from);
      // At the foot both the line and the lights along the car give way; at the left the panel's own shade covers the thin ones.
      const foot = wide ? 0.8 * (1 - beside) * words : 0;
      const keep: [number, number] = wide ? [beside * words, foot] : [0, words];
      places?.set({ t, time, dt: still || cut ? undefined : dt, head, keep, shade: seen * (1 - quiet) });
      // It blows the way the light on the car runs, harder behind a car that is launched.
      dust.set({ ...look.dust, amount: look.dust.amount * (1 - 0.9 * quiet), gust: launch.speed / 45, ground: way.ground, time, dt: still ? undefined : cut ? 0 : dt, camera, height: renderer.domElement.height, run, keep });
      // It goes by as the car drives or falls, and thins out there, where the streaks of light are what is seen. By the
      // finish it is as bright as the start lights make it.
      const { wind: draught, beams, amount } = look.smoke;
      const drifting = [draught, way.falls ? way.sets[0].y : 0, run] as const;
      const drift = still ? air_.put(...drifting, time) : air_.step(...drifting, cut ? 0 : dt);
      const hangs = amount * seen * (1 - 0.75 * way.flood) * (1 - 0.8 * quiet) * (0.25 + 0.75 * Math.min(1, lit)) * (1 - look.white) * (1 - way.inside);
      const screen = screens.get(id);
      const read = screen?.parent?.visible && screen.parent.parent?.visible;
      if (read) {
        screen.updateWorldMatrix(true, false);
        clear.to.copy(screen.matrixWorld).invert();
      }
      reading = read ? { at: screen.matrixWorld, half: clear.half } : undefined;
      smoke = hangs > 0.004 ? { amount: hangs, wind: draught, beams, color: look.hue, drift, keep, clear: read ? clear : undefined } : undefined;
      racing.set({
        color: line,
        bends: look.bends,
        fallen: falling ? way.sets[0].y : way.falls || way.free > 0 ? Infinity : 0,
        up: Math.max(0, Math.min(1, wind[1])),
        free: way.free,
        dip: bounce.y,
        time,
        run,
        gone: launch.gone,
        // While the car floats it stays back, behind the car, the words and the skills' lines; as it drives it leads on.
        // Before the leap it is most of what there is to see, and doesn't go dark with the rest.
        power: look.line * (0.4 + 0.6 * Math.max(seen, way.to === LEAP.to ? way.flood : 0)) * lit * (1 - 0.86 * way.free * (1 - Math.min(1, Math.max(way.flood, Math.abs(shift) / 0.8)))) * (way.to === LEAP.to ? 1 + 0.9 * way.flood : 1),
        solid: look.white,
        ahead: 1 - Math.min(1, 1.6 * (way.falls ? way.flood : 0)),
        lift: way.lift,
        keep,
      });
      if (car) {
        const p = carAt(id, local, time, launch);
        const moved: Record<string, Place> = {};
        for (const [part, k] of Object.entries(raised)) {
          moved[part] = { at: [0, 0.2 * k, 0], turn: [0, 0, 0] };
        }
        open = p.open;
        guards = Math.min(1, Math.max(0, shift));
        // How much room it has to float in, here.
        const room = roam(focus, way.flood, way.inside);
        const { face: turnedTo, calm } = overName(face.map((f) => f * room) as unknown as Vec3, room, (1 - beside) * (1 - look.white));
        push(still ? 0 : way.free * calm, pointer, cut ? 0 : dt);
        apart = Object.keys(moved);
        car.set({ at: [p.at[0], p.at[1] + way.lift, p.at[2]], turn: p.turn, open: p.open, apart: moved, squat: p.squat + way.push, sink: landing.sink, air: way.air, hang: bounced(hang(time, way.free, p.open, wide ? roomFor(turnedTo, p.open, guards) : turnedTo, calm * (wide ? 1 : 0.75)), bounce, roam(focus, 0, way.inside) * (1 - p.open)), eye: camera, time, nudged, steer: turned, scan: p.scan, roll: (p.drive + run) / WHEEL, hue: line, heat, lamp: p.lamp, seep: 1 - 0.7 * look.white, flow: look.flow.map((v) => v * (1 - hush)) as unknown as FlowLook, lit: still ? stillLines(id) : deal.lit, tail: look.tail + (5 - look.tail) * Math.min(1, way.flood * 1.5), wind, keep: [0, foot] });
        // What is drawn on it goes with it.
        for (const { id: which } of way.sets) sets.get(which)!.carry?.(car.group.position, car.group.quaternion);
        // Its engine runs, harder as it goes; not in the paddock, where it hangs in still, cool air.
        const engine = (0.6 + 0.4 * Math.min(1, way.flood + launch.lit / 5 + launch.speed / 60)) * (1 - look.white) * (1 - p.open);
        haze = plumesOf({ at: [p.at[0], p.at[1] + way.lift, p.at[2]], turn: p.turn, wind, engine, brakes: heat });
        // Its shadow lies under it, and thins as its floor comes away.
        const spot = floor.mesh.userData.car as number[];
        [spot[0], spot[1], spot[2], spot[3]] = [p.at[0], p.at[2], p.turn, 0.95 * (1 - 0.3 * p.open) * Math.max(0, 1 + way.floor / 5) * (1 - 0.6 * Math.min(1, way.lift))];
      }
    },
    before(r, s, c) {
      if (look.floor.shine > 0) floor.reflect(r, s, c, [dust.group]);
    },
    async car(model, shadow, ready) {
      const built = buildCar(model, isLight(tier));
      built.group.visible = false;
      group.add(built.group);
      await ready(built.group);
      built.group.visible = true;
      car = built;
      if (shadow) (floor.mesh.userData.shadow as (t: Texture) => void)(shadow);
    },
    async camera(model, ready) {
      const mount = group.getObjectByName("camera-mount");
      model.scale.setScalar(CCTV.scale);
      lookDown(model);
      model.visible = false;
      model.traverse((o) => {
        if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) dissolve(o.material);
      });
      mount?.add(model);
      await ready(model);
      model.visible = true;
    },
    async places(built, ready) {
      for (const { stop, group: g } of built.all) {
        sets.get(stop)!.group.add(g);
        await ready(g);
      }
      places = built;
    },
    dress: floor.dress,
    resize(w, h) {
      floor.resize(w, h);
      wide = w > 1.2 * h;
      aspect = w / h;
    },
    retier(next) {
      floor.retier(next);
    },
    all(show) {
      for (const [id, s] of sets) s.group.visible = show || shown.includes(id);
      stream.mesh.visible = gate.group.visible = show;
      if (show) floor.mesh.visible = true;
    },
    ahead: () => studios.next([...ids.map((id) => LOOKS[id].studio), ...PIT_LOOKS.map((l) => l.studio)]),
    refresh: () => studios.clear(),
    state: () => ({ stop: showing, car: !!car, open, apart, studios: studios.count(), mirror: floor.width(), place: places?.all.find((p) => p.group.visible)?.id }),
    part(name) {
      if (!car) return null;
      const v = car.where(name);
      return [v.x, v.y, v.z];
    },
  };
}
