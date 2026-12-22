import { type Mesh, MeshStandardMaterial, type Texture, type WebGLRenderer } from "three";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import type { PhotoSlot } from "../loading/parts";

/* Luvneet's own car photos on the hoardings and the paddock's walls, loaded in lap order after the first
   frame. Each photo is a KTX2 file (`npm run photos`) the GPU keeps compressed. A photo that fails to load,
   or whose slot isn't there, leaves its board as it was, with a warning. */

/** One photo as `npm run photos` lists it in photos.json: also its project on the photo site and its size. */
export type PhotoEntry = PhotoSlot & { project: string; width: number; height: number };

/** Loads a photo's texture, reporting the download's progress. */
export type PhotoLoader = { load(url: string, onProgress?: (e: ProgressEvent) => void): Promise<Texture> };

/** How brightly a photo glows: lit boards in the night, as the plain boards are. */
const GLOW = 0.6;

/** A photo loader over the page's KTX2 decoder. */
export function ktx2Photos(renderer: WebGLRenderer, loader: KTX2Loader): PhotoLoader {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return {
    load: (url, onProgress) =>
      loader.loadAsync(url, onProgress).then((t) => {
        t.anisotropy = anisotropy;
        return t;
      }),
  };
}

/** Puts photos on their slots one at a time, each with a material of its own. `place` never rejects: false
    when the photo didn't load (with a warning) or its slot isn't there. `slots` is read at each placing: the
    paddock's walls come with its model. `base` is the site's base URL (photos/ under it). */
export function createPhotoPlacer(slots: () => Mesh[], base: string, loader: PhotoLoader) {
  return {
    async place(p: PhotoSlot, onProgress?: (e: ProgressEvent) => void): Promise<boolean> {
      if (!slots()[p.slot]) return false;
      let texture: Texture;
      try {
        texture = await loader.load(`${base}photos/${p.file}`, onProgress);
      } catch (e) {
        console.warn(`The photo ${p.id} didn't load, so its board stays plain.`, e);
        return false;
      }
      const slot = slots()[p.slot];
      if (!slot) return false;
      const material = (slot.material instanceof MeshStandardMaterial ? slot.material : new MeshStandardMaterial()).clone();
      material.map = texture;
      material.emissiveMap = texture;
      material.color.set(0xffffff);
      material.emissive.set(0xffffff);
      material.emissiveIntensity = GLOW;
      material.needsUpdate = true;
      slot.material = material;
      return true;
    },
  };
}
