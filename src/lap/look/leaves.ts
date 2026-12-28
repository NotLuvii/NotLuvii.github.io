import { CanvasTexture, Color, CustomBlending, DoubleSide, LinearFilter, Mesh, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, type Texture, Vector2, Vector4, type WebGLRenderer, WebGLRenderTarget } from "three";
import { LENS_PX, type Pose3 } from "../pages";

/* The pages of words, drawn into the picture (src/lap/panes.ts hands them over): each a sheet that turns as its CSS
   transform says (src/lap/pages.ts), and curls on its way, which CSS can't; all on one clear picture the size of the
   screen, which the composite lays over the scene and under the liquid. Colours are the page's own (sRGB). */

export type Sheet = {
  /** The page as the browser drew it, and the shade behind it. */
  words: CanvasTexture;
  shade: CanvasTexture;
  pose: Pose3;
  /** How much of it is there, and of its shade. */
  alpha: number;
  shaded: number;
  /** The page's size, in CSS px. */
  width: number;
  height: number;
};

/** A canvas as the graphics card takes it: as it is, no colour changed, nothing turned over. */
export function sheetTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(canvas);
  t.colorSpace = NoColorSpace;
  t.premultiplyAlpha = true;
  t.generateMipmaps = false;
  t.flipY = false;
  t.minFilter = t.magFilter = LinearFilter;
  return t;
}

export type LeavesPass = { readonly texture: Texture; material: ShaderMaterial; render(renderer: WebGLRenderer, sheets: readonly Sheet[]): void; resize(width: number, height: number): void; dispose(): void };

export function createLeavesPass(): LeavesPass {
  const target = new WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, samples: 4 });
  const material = new ShaderMaterial({
    name: "look:leaves",
    uniforms: { tPage: { value: null as Texture | null }, uAlpha: { value: 1 }, uSize: { value: new Vector2(1, 1) }, uTurn: { value: new Vector4() }, uAbout: { value: new Vector2() }, uBend: { value: 0 }, uZ: { value: 0 } },
    // As CSS has it: about a point, first round the upright, then the level, then towards the eye.
    vertexShader: /* glsl */ `
      uniform vec2 uSize, uAbout;
      uniform vec4 uTurn;
      uniform float uBend, uZ;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec2 a = uv * uSize - uAbout;
        float x = a.x * uTurn.x;
        float z = -a.x * uTurn.y;
        // Its two ends curl away from the middle.
        float far = (uv.x - 0.5) * 2.0;
        z += uBend * far * far;
        float y = a.y * uTurn.z - z * uTurn.w;
        z = a.y * uTurn.w + z * uTurn.z + uZ;
        float away = max(1.0 - z / ${LENS_PX.toFixed(1)}, 0.05);
        vec2 at = (vec2(x, y) + uAbout) / uSize * 2.0 - 1.0;
        gl_Position = vec4(at.x, -at.y, 0.0, away);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tPage;
      uniform float uAlpha;
      varying vec2 vUv;
      void main() {
        gl_FragColor = texture2D(tPage, vUv) * uAlpha;
      }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    transparent: true,
    // Its rows go down, the screen's up.
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const geometry = new PlaneGeometry(1, 1, 24, 1);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const RAD = Math.PI / 180;
  const flat: Pose3 = { yaw: 0, pitch: 0, z: 0, bend: 0, ox: 0.5, oy: 0.5 };
  return {
    material,
    get texture() {
      return target.texture;
    },
    render(renderer, sheets) {
      const [color, alpha, clear] = [renderer.getClearColor(new Color()), renderer.getClearAlpha(), renderer.autoClear];
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.autoClear = false;
      const u = material.uniforms;
      const put = (t: Texture, s: Sheet, p: Pose3, a: number) => {
        if (a <= 0.002) return;
        u.tPage.value = t;
        u.uAlpha.value = a;
        u.uSize.value.set(s.width, s.height);
        u.uAbout.value.set(p.ox * s.width, p.oy * s.height);
        u.uTurn.value.set(Math.cos(p.yaw * RAD), Math.sin(p.yaw * RAD), Math.cos(p.pitch * RAD), Math.sin(p.pitch * RAD));
        u.uBend.value = p.bend;
        u.uZ.value = p.z;
        renderer.render(scene, camera);
      };
      for (const s of sheets) {
        put(s.shade, s, flat, s.alpha * s.shaded);
        put(s.words, s, s.pose, s.alpha);
      }
      renderer.autoClear = clear;
      renderer.setClearColor(color, alpha);
    },
    resize(width, height) {
      target.setSize(width, height);
    },
    dispose() {
      target.dispose();
      material.dispose();
      geometry.dispose();
    },
  };
}
