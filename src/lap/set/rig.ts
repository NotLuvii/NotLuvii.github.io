import { BackSide, BoxGeometry, Color, DataTexture, Group, LinearFilter, Mesh, MeshBasicMaterial, PMREMGenerator, PointLight, Scene, SpotLight, type Texture, type WebGLRenderer, WebGLRenderTarget } from "three";
import type { Vec3 } from "../keyframes";
import { cloth } from "./lit";

/* The lighting, the same lamps in every set and only moved and coloured, so no shader is ever made twice:
   a key, a rim from behind, a low fill, and the glow of the trails. The key and the rim throw the car's shadows on
   itself, on all but the light tiers; its shadow on the floor is baked (floor.ts), and so is what of the studio's light
   reaches each point of it (lit.ts). What the paintwork reflects is that small studio, of soft lamps, built for each
   set. */

export type Lamp = { at: Vec3; to?: Vec3; color: Vec3; power: number };
export type RigLook = { key: Lamp; rim: Lamp; fill: Lamp; trail: Lamp };
/** A studio for the paintwork: its walls' colour, and strips of light (middle, size, colour). */
export type Studio = { wall: Vec3; strips: { at: Vec3; size: Vec3; color: Vec3 }[] };

/** `power`: how much of it all is on, 0–1; `fill` of the fill lamp besides. */
export type Rig = { group: Group; set(l: RigLook, power?: number, fill?: number): void };

export function buildRig(shadows = false): Rig {
  const group = new Group();
  group.name = "rig";
  const key = new SpotLight(0xffffff, 1, 0, 0.62, 0.8, 1.6);
  const rim = new SpotLight(0xffffff, 1, 0, 0.8, 0.9, 1.6);
  const fill = new PointLight(0xffffff, 1, 0, 1.8);
  const trail = new PointLight(0xffffff, 1, 0, 1.8);
  for (const l of shadows ? [key, rim] : []) {
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.camera.near = 2;
    l.shadow.camera.far = 16;
    l.shadow.bias = -0.0006;
    l.shadow.normalBias = 0.012;
    l.shadow.radius = 2.5;
  }
  group.add(key, key.target, rim, rim.target, fill, trail);
  const put = (l: SpotLight | PointLight, o: Lamp, power: number) => {
    l.position.set(...o.at);
    l.color.setRGB(...o.color);
    l.intensity = o.power * power;
    if (l instanceof SpotLight) l.target.position.set(...(o.to ?? [0, 0.4, 0]));
  };
  return {
    group,
    set(l, power = 1, lit = 1) {
      put(key, l.key, power);
      put(rim, l.rim, power);
      put(fill, l.fill, power * lit);
      put(trail, l.trail, power);
    },
  };
}

/** How a strip's light lies on it (lit.ts). */
function lit(): DataTexture {
  const N = 32;
  const at = (i: number) => ((i + 0.5) / N) * 2 - 1;
  const t = new DataTexture(new Uint8Array(Array.from({ length: N * N }, (_, i) => [...Array(3).fill(Math.round(255 * cloth(at(i % N), at(Math.floor(i / N))))), 255]).flat()), N, N);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The studios' reflections: each made once, by one generator, so its shaders are made once too. `of` makes
    one that is wanted and not there yet; `next` makes them ahead, one a call. `size`: a reflection's side, in
    pixels. */
export function createStudios(renderer: WebGLRenderer, size: number) {
  let made = new Map<Studio, WebGLRenderTarget>();
  let gen = new PMREMGenerator(renderer);
  return {
    of(studio: Studio): Texture {
      const known = made.get(studio);
      if (known) return known.texture;
      const scene = new Scene();
      const box = new BoxGeometry();
      const room = new Mesh(box, new MeshBasicMaterial({ color: new Color(...studio.wall), side: BackSide }));
      room.scale.setScalar(24);
      scene.add(room);
      const map = lit();
      for (const s of studio.strips) {
        const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(...s.color), map }));
        m.position.set(...s.at);
        m.scale.set(...s.size);
        scene.add(m);
      }
      const target = gen.fromScene(scene, 0.015, 0.1, 60, { size });
      scene.traverse((o) => o instanceof Mesh && (o.material as MeshBasicMaterial).dispose());
      box.dispose();
      map.dispose();
      made.set(studio, target);
      return target.texture;
    },
    /** Makes the first of these that isn't made: false when all are. */
    next(all: Studio[]): boolean {
      const missing = all.find((s) => !made.has(s));
      if (missing) this.of(missing);
      return !!missing;
    },
    count: () => made.size,
    /** After a lost GPU context, or at the end: the next `of` makes each afresh. */
    clear() {
      for (const t of made.values()) t.dispose();
      made = new Map();
      gen.dispose();
      gen = new PMREMGenerator(renderer);
    },
  };
}
export type Studios = ReturnType<typeof createStudios>;
