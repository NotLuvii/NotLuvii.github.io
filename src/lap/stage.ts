import { Color, Fog, MathUtils, PerspectiveCamera, Scene, WebGLRenderer, type Material, type Mesh, type Object3D } from "three";
import type { Pose } from "./keyframes";
import { TIERS, type Tier } from "./tier";
import { FOG } from "./world/surface";

export type Stage = {
  scene: Scene;
  /** The renderer, for loaders that must know what the GPU supports (KTX2). */
  readonly renderer: WebGLRenderer;
  /** Draw the scene from a pose, swayed by the pointer parallax (each axis −1…1). */
  render(pose: Pose, sway?: { x: number; y: number }): void;
  resize(): void;
  dispose(): void;
  /** Compiles the shaders an object needs before it joins the scene, off the main thread where the
      browser allows, so its first frame doesn't stall. Settles at once while the context is lost. */
  compile(o: Object3D): Promise<void>;
  /** True while the GPU context is lost: the loop skips rendering until it comes back. */
  readonly lost: boolean;
  /** True when the last frame drawn no longer stands (a resize, a restored context): draw again even if
      nothing has moved. Set it to ask for a redraw. */
  stale: boolean;
};

const BG = 0x050505;
/** The most the pointer parallax turns the camera, each way. */
const SWAY = MathUtils.degToRad(1.5);

/** The renderer, scene and camera behind the lap. The pixel ratio is capped by the quality tier, and a
    lost GPU context (a phone backgrounding the tab, a driver reset) pauses rendering until three.js
    restores it; the page's text never depends on it. */
export function createStage(canvas: HTMLCanvasElement, tier: Tier): Stage {
  const { maxDpr, renderScale, msaa } = TIERS[tier];
  const renderer = new WebGLRenderer({ canvas, antialias: msaa, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, maxDpr) * renderScale);
  renderer.setClearColor(BG, 1);

  const scene = new Scene();
  scene.background = new Color(BG);
  scene.fog = new Fog(BG, FOG.near, FOG.far);
  const camera = new PerspectiveCamera(50, 1, 0.1, 1000);

  let lost = false;
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
  };
  const onRestored = () => {
    lost = false;
    resize();
  };
  let stale = true;
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    stale = true;
  }
  resize();

  function render(pose: Pose, sway = { x: 0, y: 0 }) {
    if (lost) return;
    camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    camera.lookAt(pose.look[0], pose.look[1], pose.look[2]);
    camera.rotateZ(MathUtils.degToRad(pose.roll));
    camera.rotateY(-sway.x * SWAY);
    camera.rotateX(-sway.y * SWAY);
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);
    stale = false;
  }

  function dispose() {
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
    scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as Material[];
      for (const mat of mats) mat.dispose();
    });
    renderer.dispose();
  }

  const compile = (o: Object3D): Promise<void> => (lost ? Promise.resolve() : renderer.compileAsync(o, camera, scene).then(() => undefined));

  return {
    scene,
    renderer,
    render,
    resize,
    dispose,
    compile,
    get lost() {
      return lost;
    },
    get stale() {
      return stale;
    },
    set stale(v: boolean) {
      stale = v;
    },
  };
}
