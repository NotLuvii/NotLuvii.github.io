import { BackSide, BoxGeometry, Color, Group, Mesh, MeshBasicMaterial, PMREMGenerator, PointLight, Scene, SpotLight, type Texture, type WebGLRenderer, WebGLRenderTarget } from "three";
import type { Vec3 } from "../keyframes";

/* The lighting, the same lamps in every set and only moved and coloured, so no shader is ever made twice:
   a key with a shadow, a rim from behind, a low fill, and the glow of the trails. What the paintwork
   reflects is a small studio of light strips built for each set. */

export type Lamp = { at: Vec3; to?: Vec3; color: Vec3; power: number };
export type RigLook = { key: Lamp; rim: Lamp; fill: Lamp; trail: Lamp };
/** A studio for the paintwork: its walls' colour, and strips of light (middle, size, colour). */
export type Studio = { wall: Vec3; strips: { at: Vec3; size: Vec3; color: Vec3 }[] };

export type Rig = { group: Group; set(l: RigLook): void; shadows(on: boolean): void };

export function buildRig(shadows: boolean): Rig {
  const group = new Group();
  group.name = "rig";
  const key = new SpotLight(0xffffff, 1, 0, 0.62, 0.8, 1.6);
  const rim = new SpotLight(0xffffff, 1, 0, 0.8, 0.9, 1.6);
  const fill = new PointLight(0xffffff, 1, 0, 1.8);
  const trail = new PointLight(0xffffff, 1, 0, 1.8);
  key.castShadow = shadows;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 5;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 24;
  group.add(key, key.target, rim, rim.target, fill, trail);
  const put = (l: SpotLight | PointLight, o: Lamp) => {
    l.position.set(...o.at);
    l.color.setRGB(...o.color);
    l.intensity = o.power;
    if (l instanceof SpotLight) l.target.position.set(...(o.to ?? [0, 0.4, 0]));
  };
  return {
    group,
    set(l) {
      put(key, l.key);
      put(rim, l.rim);
      put(fill, l.fill);
      put(trail, l.trail);
    },
    shadows(on) {
      key.castShadow = on;
    },
  };
}

/** The studios' reflections, each made the first time its set is shown. */
export function createStudios(renderer: WebGLRenderer) {
  let made = new Map<Studio, WebGLRenderTarget>();
  return {
    of(studio: Studio): Texture {
      const known = made.get(studio);
      if (known) return known.texture;
      const scene = new Scene();
      const box = new BoxGeometry();
      const room = new Mesh(box, new MeshBasicMaterial({ color: new Color(...studio.wall), side: BackSide }));
      room.scale.setScalar(24);
      scene.add(room);
      for (const s of studio.strips) {
        const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(...s.color) }));
        m.position.set(...s.at);
        m.scale.set(...s.size);
        scene.add(m);
      }
      const gen = new PMREMGenerator(renderer);
      const target = gen.fromScene(scene, 0.015, 0.1, 60);
      gen.dispose();
      scene.traverse((o) => o instanceof Mesh && (o.material as MeshBasicMaterial).dispose());
      box.dispose();
      made.set(studio, target);
      return target.texture;
    },
    /** After a lost GPU context, or at the end: the next `of` makes each afresh. */
    clear() {
      for (const t of made.values()) t.dispose();
      made = new Map();
    },
  };
}
export type Studios = ReturnType<typeof createStudios>;
