// Traces the lines of the car's bodywork off its model, for the light that runs along them.
//   npm run bodylines      writes src/lap/set/bodylines.ts
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

const BODY = /^(tub|nose|cover|pod-left|pod-right|engine|floor)$/;

export async function readBody(file) {
  await MeshoptDecoder.ready;
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder }).read(file);
  const triangles = [];
  const walk = (node, part) => {
    const mesh = node.getMesh();
    const m = node.getWorldMatrix();
    const kind = (node.getName().split(":")[1] ?? "").split(".")[0];
    if (mesh && BODY.test(part) && /paint|carbon/.test(kind))
      for (const p of mesh.listPrimitives()) {
        const at = p.getAttribute("POSITION");
        const index = p.getIndices();
        const v = (i) => {
          const [x, y, z] = at.getElement(index.getScalar(i), []);
          return [0, 1, 2].map((a) => m[a] * x + m[4 + a] * y + m[8 + a] * z + m[12 + a]);
        };
        for (let i = 0; i < index.getCount(); i += 3) {
          const t = [v(i), v(i + 1), v(i + 2)];
          triangles.push({ t, from: Math.min(...t.map((q) => q[2])), to: Math.max(...t.map((q) => q[2])) });
        }
      }
    for (const c of node.listChildren()) walk(c, part);
  };
  for (const n of doc.getRoot().listScenes()[0].listChildren()) walk(n, n.getName());
  /** The furthest the body reaches along `axis`, on the line through (o, z). */
  const reach = (axis, o, z) => {
    const b = 1 - axis;
    let best = -Infinity;
    for (const { t: [p, q, r], from, to } of triangles) {
      if (z < from || z > to) continue;
      const d = (q[2] - r[2]) * (p[b] - r[b]) + (r[b] - q[b]) * (p[2] - r[2]);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((q[2] - r[2]) * (o - r[b]) + (r[b] - q[b]) * (z - r[2])) / d;
      const w = ((r[2] - p[2]) * (o - r[b]) + (p[b] - r[b]) * (z - r[2])) / d;
      if (u >= 0 && w >= 0 && u + w <= 1) best = Math.max(best, u * p[axis] + w * q[axis] + (1 - u - w) * r[axis]);
    }
    return best;
  };
  return { top: (x, z) => reach(1, x, z), side: (y, z) => reach(0, y, z) };
}

/** Where each line runs, by hand: seen from above (`x` at each z, its height measured) or from the side (`y` at each
    z, how far out measured). Front to back. */
const PLAN = {
  /** The edge of the nose's top, round the rim of the cockpit, down the engine cover's foot. */
  crease: [{ by: "top", at: [[2.1, 0.09], [1.65, 0.11], [1.2, 0.13], [0.9, 0.17], [0.7, 0.2], [0.4, 0.21], [0.1, 0.22], [-0.2, 0.2], [-0.5, 0.16], [-0.8, 0.12], [-1.1, 0.09], [-1.5, 0.06], [-1.7, 0.055]] }],
  /** The flank of the nose and the tub, then over the side pod's shoulder and in with its tail. */
  flank: [
    { by: "side", at: [[2.1, 0.37], [1.5, 0.4], [0.9, 0.43], [0.5, 0.46]] },
    { by: "top", at: [[0.24, 0.42], [0.0, 0.5], [-0.3, 0.48], [-0.6, 0.38], [-0.9, 0.3], [-1.02, 0.28]] },
  ],
  /** Low down: out round the side pod's foot, and in at the waist. */
  waist: [{ by: "side", at: [[0.95, 0.2], [0.6, 0.2], [0.3, 0.13], [0.1, 0.28], [-0.3, 0.3], [-0.7, 0.2], [-1.05, 0.2]] }],
  /** The ridge behind the airbox. */
  spine: [{ by: "top", at: [[-0.28, 0.035], [-0.8, 0.03], [-1.35, 0.025], [-1.85, 0.02]] }],
  // A second of each beside it, so that there are more than are ever lit at once (src/lap/set/deal.ts).
  /** Along the middle of the nose, to the cockpit. */
  crown: [{ by: "top", at: [[2.1, 0.035], [1.6, 0.04], [1.2, 0.05], [0.95, 0.06]] }],
  /** Along the nose's side, lower, and over the outside of the pod. */
  cheek: [
    { by: "side", at: [[2.05, 0.32], [1.5, 0.33], [0.9, 0.35], [0.5, 0.37]] },
    { by: "top", at: [[0.2, 0.56], [-0.05, 0.6], [-0.35, 0.56], [-0.7, 0.44], [-0.95, 0.36]] },
  ],
  /** Down the engine cover's flank. */
  shoulder: [{ by: "top", at: [[-0.35, 0.12], [-0.8, 0.08], [-1.3, 0.05], [-1.6, 0.045]] }],
};
/** How far off the surface the light runs, in metres. */
const OFF = 0.012;
const STEP = 0.05;

export function trace(body) {
  const between = (at, z) => {
    const i = Math.max(1, at.findIndex(([q]) => q <= z));
    const [[a, p], [b, q]] = [at[i - 1], at[i]];
    return p + ((q - p) * (a - z)) / (a - b);
  };
  return Object.fromEntries(
    Object.entries(PLAN).map(([name, runs]) => {
      let line = runs.flatMap(({ by, at }) => {
        const out = [];
        for (let z = at[0][0]; z >= at.at(-1)[0] - 1e-9; z -= STEP) {
          const o = between(at, z);
          const reach = body[by](o, z);
          if (Number.isFinite(reach)) out.push(by === "top" ? [o, reach + OFF, z] : [reach + OFF, o, z]);
        }
        return out;
      });
      // Winglets, mirrors and gaps are not the line of the body: the middle of its neighbours stands for each point,
      // then what is left is made even.
      const near = (i, r) => line.slice(Math.max(0, i - Math.min(r, i, line.length - 1 - i)), i + Math.min(r, i, line.length - 1 - i) + 1);
      const middle = (v) => v.sort((a, b) => a - b)[v.length >> 1];
      line = line.map((p, i) => [middle(near(i, 4).map((q) => q[0])), middle(near(i, 4).map((q) => q[1])), p[2]]);
      for (let k = 0; k < 3; k++) line = line.map((p, i) => [0, 1, 2].map((a) => near(i, 2).reduce((s, q) => s + q[a], 0) / near(i, 2).length));
      return [name, line];
    }),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lines = trace(await readBody("public/models/car.glb"));
  const rows = Object.entries(lines).map(([name, line]) => `  ${name}: [${line.map((p) => `[${p.map((v) => +v.toFixed(3)).join(", ")}]`).join(", ")}],`);
  await writeFile(
    "src/lap/set/bodylines.ts",
    `import type { Vec3 } from "../keyframes";\n\n/* The lines of the car's bodywork, on its left side, front to back, in metres. Traced off the model by\n   tools/bodylines.mjs (npm run bodylines): change them there. */\n\nexport const BODYLINES = {\n${rows.join("\n")}\n} satisfies Record<string, Vec3[]>;\nexport type BodyLine = keyof typeof BODYLINES;\n`,
  );
  console.log(Object.entries(lines).map(([n, l]) => `${n}: ${l.length} points`).join(", "));
}
