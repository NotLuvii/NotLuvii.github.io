import type { WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

/* One KTX2 decoder for the page, shared by the photos and the surfaces: three.js warns that several at
   once fight over the CPU, and one decoding worker keeps it from taking a phone's frames. Imported only by
   the lazy chunks (and by the lap lazily), so the decoder never rides in the first load. */

let shared: KTX2Loader | undefined;

/** The page's KTX2 loader, made on first use. */
export function sharedKtx2(renderer: WebGLRenderer): KTX2Loader {
  return (shared ??= new KTX2Loader().setWorkerLimit(1).detectSupport(renderer));
}

/** Frees the decoder's worker once nothing is left to load. The textures keep their own copies. */
export function releaseKtx2(): void {
  shared?.dispose();
  shared = undefined;
}
