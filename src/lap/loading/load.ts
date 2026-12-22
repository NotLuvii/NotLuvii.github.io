import { type Object3D, RepeatWrapping, type Texture, TextureLoader, type WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { World } from "../set/world";
import { releaseKtx2, sharedKtx2 } from "./ktx2";
import type { Part } from "./parts";

/* Fetches each part and puts it on the stage, its shaders compiled first, so its first frame doesn't stall.
   Imported only once the lap has drawn, so none of it rides in the first load. */

export type LoadContext = { renderer: WebGLRenderer; world: World; base: string; compile(o: Object3D): Promise<void>; redraw(): void };

export async function loadPart(part: Part, ctx: LoadContext, progress: (url: string, e: ProgressEvent) => void): Promise<boolean> {
  const url = (f: string) => `${ctx.base}${f}`;
  if (part.id === "asphalt") {
    const ktx2 = sharedKtx2(ctx.renderer);
    const load = async (f: string): Promise<Texture> => {
      const t = await ktx2.loadAsync(url(f), (e) => progress(f, e));
      t.wrapS = t.wrapT = RepeatWrapping;
      // The floor is 90 m across, and a scan about 2 m.
      t.repeat.set(42, 42);
      t.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
      return t;
    };
    const [normal, rough] = await Promise.all(part.files.map(load));
    ctx.world.dress({ normal, rough });
    releaseKtx2();
    return true;
  }
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [model, shadow] = await Promise.all([
    gltf.loadAsync(url(part.files[0]), (e) => progress(part.files[0], e)).then((g) => g.scene),
    // Without its shadow the car floats a little; it still comes.
    part.id === "car" ? new TextureLoader().loadAsync(url(part.files[1])).catch(() => undefined) : undefined,
  ]);
  if (part.id === "car") ctx.world.car(model, shadow);
  else ctx.world.camera(model);
  await ctx.compile(ctx.world.group);
  return true;
}
