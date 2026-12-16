import { type Mesh, MeshStandardMaterial, type Texture, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

/* Luvneet's own car photos on the hoardings and the paddock's walls, loaded after the props in a chunk
   of their own. Each photo is a KTX2 file (`npm run photos`) the GPU keeps compressed. A photo that fails
   to load, or whose slot isn't there, leaves its board as it was, with a warning. */

/** One photo: its photo-site id, its file under photos/, its project on the photo site, its size, and
    its slot (0–11 the hoarding boards, then the paddock's walls, left to right). */
export type PhotoEntry = { id: string; file: string; project: string; width: number; height: number; slot: number };

/** Fetches a photo file and gives its texture. */
export type PhotoLoad = (url: string) => Promise<Texture>;

/** How brightly a photo glows: lit boards in the night, as the plain boards are. */
const GLOW = 0.6;

/** The KTX2 loader, with the Basis Universal transcoder three.js ships beside it (the build bundles it,
    fingerprinted, so it always matches this three.js). */
function ktx2(renderer: WebGLRenderer): PhotoLoad {
  const loader = new KTX2Loader().detectSupport(renderer);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return (url) =>
    loader.loadAsync(url).then((t) => {
      t.anisotropy = anisotropy;
      return t;
    });
}

async function fetchManifest(base: string): Promise<PhotoEntry[]> {
  const r = await fetch(`${base}photos/photos.json`);
  if (!r.ok) throw new Error(`photos.json: ${r.status}`);
  return (await r.json()) as PhotoEntry[];
}

/** Puts every photo in the manifest on its slot, each with a material of its own. Never rejects; gives
    the number of photos placed. `base` is the site's base URL (photos/ under it). */
export async function loadPhotos(
  renderer: WebGLRenderer,
  slots: Mesh[],
  base: string,
  load: PhotoLoad = ktx2(renderer),
  manifest?: PhotoEntry[],
): Promise<number> {
  let entries: PhotoEntry[];
  try {
    entries = manifest ?? (await fetchManifest(base));
  } catch (e) {
    console.warn("The photo list didn't load, so the boards stay plain.", e);
    return 0;
  }
  const placed = await Promise.all(
    entries.map(async (p) => {
      const slot = slots[p.slot];
      if (!slot) return false;
      let texture: Texture;
      try {
        texture = await load(`${base}photos/${p.file}`);
      } catch (e) {
        console.warn(`The photo ${p.id} didn't load, so its board stays plain.`, e);
        return false;
      }
      const material = (slot.material instanceof MeshStandardMaterial ? slot.material : new MeshStandardMaterial()).clone();
      material.map = texture;
      material.emissiveMap = texture;
      material.color.set(0xffffff);
      material.emissive.set(0xffffff);
      material.emissiveIntensity = GLOW;
      material.needsUpdate = true;
      slot.material = material;
      return true;
    }),
  );
  return placed.filter(Boolean).length;
}
