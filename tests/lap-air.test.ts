import { MeshBasicMaterial, MeshStandardMaterial, ShaderLib } from "three";
import { describe, expect, it } from "vitest";
import { dissolve } from "../src/lap/set/air";

type Shader = Parameters<MeshStandardMaterial["onBeforeCompile"]>[0];

/** The fragment shader three.js would compile for `m`. */
function compiled(m: MeshStandardMaterial | MeshBasicMaterial): string {
  const lib = m instanceof MeshStandardMaterial ? ShaderLib.standard : ShaderLib.basic;
  const shader = { fragmentShader: lib.fragmentShader, vertexShader: lib.vertexShader, uniforms: {} } as unknown as Shader;
  m.onBeforeCompile(shader, undefined as never);
  return shader.fragmentShader;
}

describe("what stands far off", () => {
  // Fog paints a thing one flat colour, and the haze behind it is brighter: it would stand there as a
  // silhouette, and vanish when its set goes. So it turns into the haze itself.
  it("goes into the haze behind it, not to a flat colour", () => {
    for (const m of [new MeshStandardMaterial(), new MeshBasicMaterial()]) {
      expect(compiled(m)).toContain("#include <fog_fragment>");
      dissolve(m);
      expect(m.transparent).toBe(true);
      expect(m.depthWrite).toBe(true);
      expect(compiled(m)).not.toContain("#include <fog_fragment>");
      expect(compiled(m)).toMatch(/gl_FragColor\.a \*= 1\.0 - smoothstep\(\s*fogNear, fogFar, vFogDepth\s*\)/);
    }
  });

  it("shares one shader among all the materials of a kind", () => {
    const [a, b] = [new MeshStandardMaterial(), new MeshStandardMaterial()].map(dissolve);
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
  });
});
