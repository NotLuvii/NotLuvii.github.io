import { Color, MathUtils, PerspectiveCamera, Scene, Vector2, WebGLRenderer, type Material, type Mesh, type Object3D } from "three";
import type { Pose } from "./keyframes";
import type { FxName } from "./look/fx";
import { NEUTRAL } from "./look/grade";
import { createPost, type LookFrame, type Post } from "./look/post";
import { pixelRatio, type Tier } from "./tier";
import { frameFov, frameShift, wholeAt } from "./framing";

export type Stage = {
  scene: Scene;
  /** The camera, as the last frame drew it (for pinning page elements to world points). */
  readonly camera: PerspectiveCamera;
  /** The renderer, for loaders that must know what the GPU supports (KTX2). */
  readonly renderer: WebGLRenderer;
  /** The look's pass chain the scene draws through: a new one after a change of tier. */
  readonly post: Post;
  /** Makes ready to draw at another tier: the look's chain made again for it and its shaders compiled, while
      the old one goes on drawing. Call what it gives just before a render: it changes the pixel ratio and
      the chain and frees the old one, and it empties the canvas, so a frame must follow at once. Passes that
      arrive later must be added again. */
  prepareTier(tier: Tier, fx: readonly FxName[]): Promise<() => void>;
  /** Draw the scene from a pose, swayed by the pointer parallax (each axis −1…1), through the look. */
  render(pose: Pose, sway?: { x: number; y: number }, look?: LookFrame): void;
  /** Draws what stands over the picture, and none of the picture (look/post.ts, `hidden`). */
  pour(look: Pick<LookFrame, "liquid" | "cover" | "leaves" | "seed">): void;
  /** Runs just before the scene draws, the camera in place (the floor's mirror). */
  before?: (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) => void;
  /** Runs whenever the picture's size in pixels has changed: the window, the screen, or the tier. */
  resized?: (width: number, height: number) => void;
  resize(): void;
  dispose(): void;
  /** Compiles the shaders an object needs before it joins the scene, off the main thread where the
      browser allows, so its first frame doesn't stall. Settles at once while the context is lost. */
  compile(o: Object3D): Promise<void>;
  /** Compiles every shader the next frame draws with: the whole scene and the look's passes. Settles at
      once while the context is lost, and never rejects: on a failure it warns, and the frame compiles them
      as it always could. */
  compileAll(): Promise<void>;
  /** True while the GPU context is lost: the loop skips rendering until it comes back. */
  readonly lost: boolean;
  /** True when the last frame drawn no longer stands (a resize, a restored context): draw again even if
      nothing has moved. Set it to ask for a redraw. */
  stale: boolean;
};

const BG = 0x050505;
/** The most the pointer parallax turns the camera, each way. */
const SWAY = MathUtils.degToRad(0.8);
/** The longest a change of tier waits for its shaders. */
const PREPARE_MS = 3000;

/** The renderer, scene and camera behind the lap. The pixel ratio is capped by the quality tier and read
    afresh on every resize and whenever the screen's ratio changes (browser zoom, the window moving to
    another screen), and a lost GPU context (a phone backgrounding the tab, a driver reset) pauses
    rendering until three.js restores it; the page's text never depends on it. */
export function createStage(canvas: HTMLCanvasElement, tier: Tier, fx: readonly FxName[] = []): Stage {
  let drawnAt = tier;
  // No antialiasing on the screen itself: the scene draws into the look's target, which is multisampled
  // where the tier antialiases.
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  const ratio = () => pixelRatio(drawnAt, devicePixelRatio || 1, canvas.clientWidth || 1, canvas.clientHeight || 1);
  renderer.setPixelRatio(ratio());
  renderer.setClearColor(BG, 1);

  const scene = new Scene();
  scene.background = new Color(BG);
  const camera = new PerspectiveCamera(50, 1, 0.1, 1000);
  let post = createPost(renderer, tier, fx);
  const buffer = new Vector2();
  let onSize: Stage["resized"];

  let lost = false;
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
  };
  const onRestored = () => {
    lost = false;
    resize();
  };
  // The browser's word of a lost context can come frames after it: asked of the context itself, it's known at once.
  const isLost = () => lost || renderer.getContext().isContextLost();
  let stale = true;
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setPixelRatio(ratio());
    renderer.setSize(w, h, false);
    renderer.getDrawingBufferSize(buffer);
    post.resize(buffer.x, buffer.y);
    onSize?.(buffer.x, buffer.y);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    stale = true;
  }
  resize();

  // A change of the screen's pixel ratio fires no resize when the window keeps its CSS size (moving to
  // another screen), so the ratio itself is watched, and the watch re-armed for each new one.
  let ratioWatch: MediaQueryList | undefined;
  const onRatio = () => {
    resize();
    watchRatio();
  };
  function watchRatio() {
    ratioWatch?.removeEventListener("change", onRatio);
    ratioWatch = matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`);
    ratioWatch.addEventListener("change", onRatio);
  }
  watchRatio();

  function render(pose: Pose, sway = { x: 0, y: 0 }, look: LookFrame = { grade: NEUTRAL, warp: 0, focus: 0, seed: 0, time: 0 }) {
    if (isLost()) return;
    camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    camera.lookAt(pose.look[0], pose.look[1], pose.look[2]);
    camera.rotateZ(MathUtils.degToRad(pose.roll));
    camera.rotateY(-sway.x * SWAY);
    camera.rotateX(-sway.y * SWAY);
    // The picture's middle moves aside, or up on a tall screen, for the words: the lens shifts, nothing bends.
    camera.fov = frameFov(pose.fov, camera.aspect, wholeAt(Math.hypot(...pose.pos)));
    camera.updateProjectionMatrix();
    const [sx, sy] = frameShift(pose.shift, camera.aspect, pose.centre);
    camera.projectionMatrix.elements[8] -= sx;
    camera.projectionMatrix.elements[9] -= sy;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // Every pass counts, the mirror's too.
    renderer.info.reset();
    stage.before?.(renderer, scene, camera);
    post.render(scene, camera, look);
    stale = false;
  }

  function dispose() {
    ratioWatch?.removeEventListener("change", onRatio);
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
    scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as Material[];
      for (const mat of mats) mat.dispose();
    });
    post.dispose();
    renderer.dispose();
  }

  // Compiled for where the scene draws (the look's half-float target, or the screen): the output's colour
  // space is part of each shader, and one compiled for the other would be compiled again on first use.
  const compile = (o: Object3D): Promise<void> => {
    if (isLost()) return Promise.resolve();
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(post.target);
    try {
      return renderer.compileAsync(o, camera, scene).then(() => undefined);
    } finally {
      renderer.setRenderTarget(was);
    }
  };

  const compileAll = (): Promise<void> => {
    if (isLost()) return Promise.resolve();
    try {
      return post.compile(scene, camera).catch((e) => console.warn("The lap couldn't compile its shaders ahead of the first frame:", e));
    } catch (e) {
      console.warn("The lap couldn't compile its shaders ahead of the first frame:", e);
      return Promise.resolve();
    }
  };

  async function prepareTier(next: Tier, nextFx: readonly FxName[]) {
    const chain = createPost(renderer, next, nextFx);
    // Compiled before the old chain goes, so the shaders both use are kept, not made again. A driver that
    // takes too long over it doesn't hold the change back: the first frame then compiles what's left.
    if (!isLost())
      try {
        await Promise.race([chain.compile(scene, camera), new Promise((r) => setTimeout(r, PREPARE_MS))]);
      } catch (e) {
        console.warn("The lap couldn't compile its lighter look ahead of its first frame:", e);
      }
    return () => {
      drawnAt = next;
      const old = post;
      post = chain;
      resize();
      old.dispose();
    };
  }

  const stage: Stage = {
    scene,
    camera,
    renderer,
    get post() {
      return post;
    },
    prepareTier,
    set resized(f: Stage["resized"]) {
      onSize = f;
    },
    render,
    pour(look) {
      if (isLost()) return;
      renderer.info.reset();
      post.render(scene, camera, { grade: NEUTRAL, warp: 0, focus: 0, time: 0, ...look, hidden: true });
    },
    resize,
    dispose,
    compile,
    compileAll,
    get lost() {
      return isLost();
    },
    get stale() {
      return stale;
    },
    set stale(v: boolean) {
      stale = v;
    },
  };
  return stage;
}
