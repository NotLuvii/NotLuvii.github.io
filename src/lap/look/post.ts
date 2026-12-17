import {
  DepthTexture,
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  Scene,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type ShaderMaterial,
  type Texture,
  type WebGLRenderer,
} from "three";
import { TIERS, type Tier } from "../tier";
import { BLOOM, createBloom } from "./bloom";
import { caScale, createComposite } from "./composite";
import { ALL_FX, type FxName } from "./fx";
import type { Grade } from "./grade";
import { fullScreenTriangle } from "./shaders";

/** What a frame of the look needs beyond the camera: the chapter's grade, the warp's strength (0–1), the
    focus distance in metres, and a seed that changes with each drawn frame (grain, dither). */
export type LookFrame = { grade: Grade; warp: number; focus: number; seed: number };
export type PassContext = { renderer: WebGLRenderer; camera: PerspectiveCamera; color: Texture; depth: DepthTexture; frame: LookFrame };
/** A pass that arrives later. "dof" returns the blurred colour, which replaces `color` for the rest of
    the chain; "streaks" returns its streak texture, which the composite adds. */
export type LazyPass = { name: "dof" | "streaks"; render(ctx: PassContext): Texture; resize(width: number, height: number): void; dispose(): void };

export type Post = {
  render(scene: Scene, camera: PerspectiveCamera, f: LookFrame): void;
  /** In drawing-buffer pixels. */
  resize(width: number, height: number): void;
  add(pass: LazyPass): void;
  dispose(): void;
  /** What actually runs, in order. */
  readonly passes: FxName[];
};

/** The passes built so far. */
const BUILT: readonly FxName[] = ["tone", "bloom", "grain", "vignette", "ca", "warp"];

/** A float colour buffer to draw into: WebGL2 needs one of these extensions to render to half floats. */
const halfFloatTargets = (renderer: WebGLRenderer) =>
  renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");

/** The look's pass chain (spec 6.4). The scene draws into a half-float target with depth, multisampled
    where the tier antialiases; the passes run on one full-screen triangle; the composite writes the
    screen. With no passes, or a GPU that can't render to half floats, the scene draws straight to the
    screen, as before the look. */
export function createPost(renderer: WebGLRenderer, tier: Tier, fx: readonly FxName[]): Post {
  renderer.info.autoReset = false;
  if (fx.length && !halfFloatTargets(renderer)) {
    console.warn("The lap's effects need half-float render targets, which this GPU doesn't offer, so it draws without them.");
    fx = [];
  }
  const wanted = fx;
  const passes = fx.filter((n) => BUILT.includes(n));
  if (!passes.length) return plain(renderer);

  const sceneTarget = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    depthTexture: new DepthTexture(1, 1),
    samples: TIERS[tier].msaa ? 4 : 0,
  });
  const composite = createComposite(passes);
  const quad = new Mesh(fullScreenTriangle(), composite);
  quad.frustumCulled = false;
  const quadScene = new Scene();
  quadScene.add(quad);
  const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const lazy: LazyPass[] = [];
  const bloom = passes.includes("bloom") ? createBloom(BLOOM.levels[tier]) : undefined;
  const size = new Vector2(1, 1);

  const draw = (material: ShaderMaterial, target: WebGLRenderTarget | null, add = false) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    const clear = renderer.autoClear;
    renderer.autoClear = !add;
    renderer.render(quadScene, quadCamera);
    renderer.autoClear = clear;
  };

  return {
    get passes() {
      return ALL_FX.filter((n) => passes.includes(n) || lazy.some((p) => p.name === n));
    },
    render(scene, camera, f) {
      renderer.info.reset();
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);
      let color: Texture = sceneTarget.texture;
      const dof = lazy.find((p) => p.name === "dof");
      if (dof) color = dof.render({ renderer, camera, color, depth: sceneTarget.depthTexture as DepthTexture, frame: f });
      if (bloom) bloom.render(color, size, draw);
      const u = composite.uniforms;
      u.tScene.value = color;
      if (bloom) u.tBloom.value = bloom.texture;
      u.uExposure.value = f.grade.exposure;
      u.uWarp.value = f.warp;
      u.uSeed.value = f.seed % 1024;
      draw(composite, null);
    },
    resize(width, height) {
      sceneTarget.setSize(width, height);
      size.set(width, height);
      bloom?.resize(width, height);
      composite.uniforms.uResolution.value.set(width, height);
      composite.uniforms.uCA.value = caScale(width, height);
      for (const p of lazy) p.resize(width, height);
    },
    add(pass) {
      // Only a pass this tier (and ?fx) asked for.
      if (!wanted.includes(pass.name) || lazy.some((p) => p.name === pass.name)) return pass.dispose();
      pass.resize(size.x, size.y);
      lazy.push(pass);
    },
    dispose() {
      sceneTarget.depthTexture?.dispose();
      sceneTarget.dispose();
      composite.dispose();
      bloom?.dispose();
      quad.geometry.dispose();
      for (const p of lazy) p.dispose();
    },
  };
}

/** No passes: the scene straight to the screen. */
function plain(renderer: WebGLRenderer): Post {
  return {
    passes: [],
    render(scene, camera) {
      renderer.info.reset();
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
    resize() {},
    add(pass) {
      pass.dispose();
    },
    dispose() {},
  };
}
