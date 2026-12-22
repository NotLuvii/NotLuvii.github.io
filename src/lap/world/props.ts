import { Color, Group, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Vec3 } from "../keyframes";
import { LANDMARKS } from "../landmarks";
import { COVER, coverSpot, place, PROPS } from "./placement";

/* The modelled props, loaded after the first frame in a chunk of their own. Each replaces the grey box
   of every landmark it stands in for; one that fails to load leaves its boxes, with a warning. */

/** Fetches a prop file and gives its scene, reporting the download's progress. */
export type PropLoad = (url: string, onProgress?: (e: ProgressEvent) => void) => Promise<Object3D>;

let loader: GLTFLoader | undefined;
const fetchGltf: PropLoad = (url, onProgress) =>
  (loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)).loadAsync(url, onProgress).then((g) => g.scene);

/** The finish gantry's lights stay off: the signal colour is the start's alone, and the intro's camera
    starts just in front of them. */
/** The start lights' glow: brighter than white, so the look's bloom catches them (the model's own value). */
export const LAMP_HDR = 4;
const finishLight = new MeshStandardMaterial({ color: new Color("#1a1c20"), roughness: 0.4 });

function put(into: Group, scene: Object3D, name: string, at: { position: Vec3; yaw: number }) {
  const prop = scene.clone();
  prop.name = name;
  prop.position.set(...at.position);
  prop.rotation.y = at.yaw;
  into.add(prop);
  return prop;
}

/** Readies the props before they join the world: the lap compiles their shaders off the main thread here,
    so their first frame doesn't stall. */
export type PropPrepare = (staged: Group) => Promise<void>;

/** Loads the props from `base` (only the files in `only`, when given), places each at its landmarks and
    hides their boxes, reporting each download's progress with its URL. Never rejects. */
export async function loadProps(
  world: Group,
  base: string,
  load: PropLoad = fetchGltf,
  prepare?: PropPrepare,
  only?: readonly string[],
  onProgress?: (url: string, e: ProgressEvent) => void,
): Promise<{ loaded: string[]; failed: string[] }> {
  const loaded: string[] = [];
  const failed: string[] = [];
  const staged = new Group();
  await Promise.all(
    [...PROPS, COVER].filter((spec) => !only || only.includes(spec.file)).map(async (spec) => {
      let scene: Object3D;
      const url = `${base}${spec.file}`;
      try {
        scene = await load(url, onProgress && ((e) => onProgress(url, e)));
      } catch (e) {
        console.warn(`The ${spec.name} prop didn't load, so its grey box stays.`, e);
        failed.push(spec.name);
        return;
      }
      if (spec === COVER) put(staged, scene, "prop:car-cover", coverSpot());
      LANDMARKS.forEach((l, i) => {
        if (!spec.kinds.includes(l.kind)) return;
        const prop = put(staged, scene, `prop:${l.stop}:${i}`, place(l, spec.align));
        if (l.kind === "finish")
          prop.traverse((o) => {
            if (o instanceof Mesh && o.name.startsWith("gantry-light-")) o.material = finishLight;
          });
        else if (l.kind === "gantry")
          prop.traverse((o) => {
            if (o instanceof Mesh && o.name.startsWith("gantry-light-")) (o.material as MeshStandardMaterial).emissiveIntensity = LAMP_HDR;
          });
      });
      loaded.push(spec.name);
    }),
  );
  if (prepare)
    try {
      await prepare(staged);
    } catch (e) {
      console.warn("The props' shaders didn't compile ahead, so they compile on first sight.", e);
    }
  for (const prop of [...staged.children]) {
    world.add(prop);
    const box = world.getObjectByName(prop.name.replace(/^prop:/, "landmark:"));
    if (box) box.visible = false;
  }
  return { loaded, failed };
}
