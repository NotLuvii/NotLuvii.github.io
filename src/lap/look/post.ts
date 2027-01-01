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
import { caScale, createComposite, LENS } from "./composite";
import { ALL_FX, type FxName } from "./fx";
import type { Grade } from "./grade";
import type { Vec3 } from "../keyframes";
import { cornersOn, hazeOn, type Plume, type Recording } from "./haze";
import { createLeavesPass, type LeavesPass, type Sheet } from "./leaves";
import { fullScreenTriangle } from "./shaders";
import { createLiquidPass, type Liquid } from "./liquid";
import type { SmokeFrame } from "./smoke";

/** What a frame of the look needs beyond the camera: the chapter's grade, the warp's strength (0–1), how
    fast the camera swings across the picture (−1 to 1, swings.ts), the
    focus distance in metres, a seed that changes with each drawn frame (grain, dither), and the ambient
    clock in seconds (the lens's drift; it stands still with ?still). */
export type LookFrame = {
  grade: Grade;
  warp: number;
  rush?: number;
  focus: number;
  /** How far off all is still sharp, from there (m). */
  deep?: number;
  seed: number;
  time: number;
  /** The liquid behind the pointer (liquid.ts). */
  liquid?: Liquid;
  /** What stands over the picture, but under the liquid: a colour (in light), and how much of it. */
  cover?: readonly [...Vec3, number];
  /** The pages of words that the picture shows itself (leaves.ts). */
  leaves?: readonly Sheet[];
  /** Nothing of the picture is to be seen: only the liquid is drawn. */
  hidden?: boolean;
  /** The hot air in the picture (haze.ts). */
  haze?: readonly Plume[];
  /** The recording on show, which the hot air doesn't bend. */
  reading?: Recording;
  /** The smoke round the car (smoke.ts): none where there is none to see. */
  smoke?: SmokeFrame;
};
export type PassContext = { renderer: WebGLRenderer; camera: PerspectiveCamera; color: Texture; depth: DepthTexture; frame: LookFrame };
/** A pass that arrives later. "ao" and "dof" return the colour, darkened in its corners or blurred, which
    replaces `color` for the rest of the chain; "streaks" and "smoke" return light which the composite adds. */
export type LazyPass = { name: "ao" | "dof" | "streaks" | "smoke"; materials: ShaderMaterial[]; render(ctx: PassContext): Texture; resize(width: number, height: number): void; dispose(): void };

export type Post = {
  render(scene: Scene, camera: PerspectiveCamera, f: LookFrame): void;
  /** In drawing-buffer pixels. */
  resize(width: number, height: number): void;
  /** Joins the picture once its shaders are compiled, or it has waited long enough for them. */
  add(pass: LazyPass): Promise<void>;
  /** Compiles every shader a frame draws with (the scene's into the look's target, then each pass's for
      the target it draws into), in parallel where the browser allows, so the next frame compiles none. A
      program is keyed by its target's colour space and tone mapping, so each is compiled against the
      target it really draws into; against another, it would be built again at its first draw. */
  compile(scene: Scene, camera: PerspectiveCamera): Promise<void>;
  /** The lens dirt, which arrives with the streaks' chunk: it brightens the bloom and streaks where it lies. */
  setDirt(texture: Texture): void;
  dispose(): void;
  /** How high the water behind the pointer stands at a place (0–1 across and up). For the tests. */
  water(at: readonly [number, number]): number;
  /** What actually runs, in order. */
  readonly passes: FxName[];
  /** Where the scene draws: the look's half-float target, or the screen (null). Shaders are compiled for it. */
  readonly target: WebGLRenderTarget | null;
};

/** The passes built so far. */
const BUILT: readonly FxName[] = ["tone", "bloom", "grain", "vignette", "ca", "warp", "liquid", "haze"];
const NO_COVER = [0, 0, 0, 0] as const;
/** How long a pass that comes later waits for its shaders, in ms. */
const PASS_MS = 3000;
/** The ones that arrive after the first frame, in a chunk of their own: the composite has a place for the
    streaks and the dirt from the start, unlit until they arrive. */
const LATER: readonly FxName[] = ["ao", "dof", "smoke", "streaks", "dirt"];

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
  const composite = createComposite(fx.filter((n) => BUILT.includes(n) || LATER.includes(n)));
  let dirt: Texture | undefined;
  const quad = new Mesh(fullScreenTriangle(), composite);
  quad.frustumCulled = false;
  const quadScene = new Scene();
  quadScene.add(quad);
  const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const lazy: LazyPass[] = [];
  const coming = new Set<string>();
  let disposed = false;
  const bloom = passes.includes("bloom") ? createBloom(BLOOM.levels[tier]) : undefined;
  const liquid = passes.includes("liquid") ? createLiquidPass() : undefined;
  const size = new Vector2(1, 1);
  // Only where the browser can hand its pages over (panes.ts).
  let leaves: LeavesPass | undefined;

  const draw = (material: ShaderMaterial, target: WebGLRenderTarget | null, add = false) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    const clear = renderer.autoClear;
    renderer.autoClear = !add;
    renderer.render(quadScene, quadCamera);
    renderer.autoClear = clear;
  };

  return {
    target: sceneTarget,
    water: (at) => liquid?.height(renderer, at) ?? 0,
    get passes() {
      return ALL_FX.filter((n) => passes.includes(n) || lazy.some((p) => p.name === n) || (n === "dirt" && dirt !== undefined));
    },
    render(scene, camera, f) {
      const u = composite.uniforms;
      if (liquid) {
        const alive = f.liquid?.alive ?? false;
        if (alive) liquid.render(f.liquid!, draw);
        else liquid.rest();
        u.tLiquid.value = liquid.texture;
        u.uCell.value.copy(liquid.cell);
        u.uLiquid.value = alive ? f.liquid!.seen : 0;
      }
      const pages = f.leaves?.length ? f.leaves : undefined;
      if (pages) {
        if (!leaves) (leaves = createLeavesPass()).resize(size.x, size.y);
        leaves.render(renderer, pages);
        u.tLeaves.value = leaves.texture;
      }
      u.uLeaves.value = pages ? 1 : 0;
      u.uCover.value.set(...(f.cover ?? NO_COVER));
      u.uSeed.value = f.seed % 1024;
      // The last picture is still in its target, under the cover.
      if (f.hidden) return draw(composite, null);
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);
      let color: Texture = sceneTarget.texture;
      for (const name of ["ao", "dof"]) {
        const pass = lazy.find((p) => p.name === name);
        if (pass) color = pass.render({ renderer, camera, color, depth: sceneTarget.depthTexture as DepthTexture, frame: f });
      }
      if (bloom) bloom.render(color, size, draw);
      const streaks = lazy.find((p) => p.name === "streaks");
      // From the sharp image, before the depth of field: an out-of-focus lamp still streaks as a crisp line.
      if (streaks) u.tStreaks.value = streaks.render({ renderer, camera, color: sceneTarget.texture, depth: sceneTarget.depthTexture as DepthTexture, frame: f });
      const smoke = f.smoke && lazy.find((p) => p.name === "smoke");
      if (smoke) u.tSmoke.value = smoke.render({ renderer, camera, color, depth: sceneTarget.depthTexture as DepthTexture, frame: f });
      u.uSmoke.value = smoke ? 1 : 0;
      u.tScene.value = color;
      u.tDepth.value = sceneTarget.depthTexture;
      u.uRange.value.set(camera.near, camera.far);
      if (passes.includes("haze")) {
        const seen = hazeOn(f.haze ?? [], camera);
        for (let i = 0; i < u.uHaze.value.length; i++) {
          u.uHaze.value[i] = seen[i]?.power ?? 0;
          if (!seen[i]) continue;
          u.uHazeFrom.value[i].copy(seen[i].from);
          u.uHazeTo.value[i].copy(seen[i].to);
        }
        const corners = f.reading && cornersOn(f.reading, camera);
        corners?.forEach((c, i) => u.uRead.value[i].copy(c));
        u.uReads.value = corners ? 1 : 0;
      }
      if (bloom) u.tBloom.value = bloom.texture;
      u.uExposure.value = f.grade.exposure;
      u.uContrast.value = f.grade.contrast;
      u.uSaturation.value = f.grade.saturation;
      u.uLift.value.set(...f.grade.lift);
      u.uGain.value.set(...f.grade.gain);
      u.uTint.value.set(...f.grade.tint);
      u.uWarp.value = f.warp;
      u.uRush.value = f.rush ?? 0;
      u.uFlash.value.set(...f.grade.lamp);
      u.uBloomStrength.value = BLOOM.strength * f.grade.bloom;
      u.uTime.value = f.time;
      draw(composite, null);
    },
    resize(width, height) {
      sceneTarget.setSize(width, height);
      size.set(width, height);
      bloom?.resize(width, height);
      liquid?.resize(width, height);
      leaves?.resize(width, height);
      composite.uniforms.uResolution.value.set(width, height);
      composite.uniforms.uCA.value = caScale(width, height);
      for (const p of lazy) p.resize(width, height);
    },
    compile(scene, camera) {
      const was = renderer.getRenderTarget();
      const pending: Promise<unknown>[] = [];
      try {
        renderer.setRenderTarget(sceneTarget);
        pending.push(renderer.compileAsync(scene, camera));
        // Bloom's passes draw into its half-float levels: any target that isn't the screen compiles alike.
        for (const m of [...(bloom?.materials ?? []), ...(liquid?.materials ?? [])]) {
          quad.material = m;
          pending.push(renderer.compileAsync(quadScene, quadCamera));
        }
        renderer.setRenderTarget(null);
        quad.material = composite;
        pending.push(renderer.compileAsync(quadScene, quadCamera));
      } finally {
        quad.material = composite;
        renderer.setRenderTarget(was);
      }
      return Promise.all(pending).then(() => undefined);
    },
    async add(pass) {
      // Only a pass this tier (and ?fx) asked for.
      if (!wanted.includes(pass.name) || coming.has(pass.name)) return pass.dispose();
      coming.add(pass.name);
      const was = renderer.getRenderTarget();
      const pending: Promise<unknown>[] = [];
      try {
        renderer.setRenderTarget(sceneTarget);
        for (const m of pass.materials) {
          quad.material = m;
          pending.push(renderer.compileAsync(quadScene, quadCamera));
        }
      } catch (e) {
        console.warn(`The lap couldn't compile its ${pass.name} ahead of its first frame:`, e);
      } finally {
        quad.material = composite;
        renderer.setRenderTarget(was);
      }
      await Promise.race([Promise.allSettled(pending), new Promise((r) => setTimeout(r, PASS_MS))]);
      if (disposed) return pass.dispose();
      pass.resize(size.x, size.y);
      lazy.push(pass);
      if (pass.name === "streaks") composite.uniforms.uStreaks.value = LENS.streaks;
    },
    setDirt(texture) {
      if (!wanted.includes("dirt") || dirt) return texture.dispose();
      dirt = texture;
      composite.uniforms.tDirt.value = texture;
      composite.uniforms.uDirt.value = 1;
    },
    dispose() {
      disposed = true;
      sceneTarget.depthTexture?.dispose();
      sceneTarget.dispose();
      composite.dispose();
      bloom?.dispose();
      liquid?.dispose();
      leaves?.dispose();
      dirt?.dispose();
      quad.geometry.dispose();
      for (const p of lazy) p.dispose();
    },
  };
}

/** No passes: the scene straight to the screen. */
function plain(renderer: WebGLRenderer): Post {
  return {
    passes: [],
    water: () => 0,
    target: null,
    render(scene, camera) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
    resize() {},
    compile(scene, camera) {
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(null);
      try {
        return renderer.compileAsync(scene, camera).then(() => undefined);
      } finally {
        renderer.setRenderTarget(was);
      }
    },
    async add(pass) {
      pass.dispose();
    },
    setDirt(texture) {
      texture.dispose();
    },
    dispose() {},
  };
}
