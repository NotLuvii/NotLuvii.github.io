import { readFileSync } from "node:fs";
import type { Object3D } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Loads props from public/models/ as the site would fetch them, failing the files named in `missing`. */
export const fromFiles =
  (missing: string[] = []) =>
  (url: string): Promise<Object3D> => {
    const name = url.split("/").pop()!;
    if (missing.includes(name)) return Promise.reject(new Error(`404: ${name}`));
    const buf = readFileSync(`public/models/${name}`);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    return new Promise((ok, fail) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(ab, "", (g) => ok(g.scene), fail));
  };
