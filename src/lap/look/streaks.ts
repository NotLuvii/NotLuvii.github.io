import { HalfFloatType, LinearFilter, Mesh, OrthographicCamera, Scene, ShaderMaterial, Vector2, WebGLRenderTarget, type WebGLRenderer } from "three";
import type { LazyPass } from "./post";
import { FULLSCREEN_VERT, fullScreenTriangle } from "./shaders";

export { lensDirt } from "./dirt";

/** Anamorphic streaks (spec 6.4), loaded after the depth of field: only light far brighter than white
    (the start lights, the lamps) streaks, sideways, across a third of the
    screen. Drawn at half width and a quarter height. */
export const STREAKS = { threshold: 2.5, knee: 0.5, steps: [1, 3, 9, 27] };

/* The bright pass: four rows of the full-size colour into one, then only what's over the threshold. */
const BRIGHT = /* glsl */ `
  #define PASS_STREAKS
  uniform sampler2D tColor;
  uniform vec2 uTexel;
  uniform float uThreshold;
  uniform float uKnee;
  varying vec2 vUv;
  void main() {
    vec3 c = vec3(0.0);
    for (int i = 0; i < 4; i++) c += min(texture2D(tColor, vUv + vec2(0.0, (float(i) - 1.5) * uTexel.y)).rgb, vec3(24.0));
    c *= 0.25;
    float br = max(c.r, max(c.g, c.b));
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-5);
    c *= max(soft, br - uThreshold) / max(br, 1e-5);
    gl_FragColor = vec4(min(c, vec3(32.0)), 1.0);
  }`;

/* One horizontal blur, `uStep` texels between taps: run at widening steps, the kernels compound into a
   long streak. */
const SMEAR = /* glsl */ `
  uniform sampler2D tInput;
  uniform float uStep;
  uniform float uTexelX;
  varying vec2 vUv;
  void main() {
    vec3 c = vec3(0.0);
    float total = 0.0;
    for (int i = -3; i <= 3; i++) {
      float w = exp(-abs(float(i)) * 0.55);
      c += texture2D(tInput, vUv + vec2(float(i) * uStep * uTexelX, 0.0)).rgb * w;
      total += w;
    }
    gl_FragColor = vec4(c / total, 1.0);
  }`;

const material = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
  new ShaderMaterial({ uniforms, vertexShader: FULLSCREEN_VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });

export function createStreaks(renderer: WebGLRenderer): LazyPass {
  const target = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const ping = target();
  const pong = target();
  const bright = material(BRIGHT, { tColor: { value: null }, uTexel: { value: new Vector2() }, uThreshold: { value: STREAKS.threshold }, uKnee: { value: STREAKS.knee } });
  const smear = material(SMEAR, { tInput: { value: null }, uStep: { value: 1 }, uTexelX: { value: 1 } });
  const quad = new Mesh(fullScreenTriangle(), bright);
  quad.frustumCulled = false;
  const scene = new Scene().add(quad);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const draw = (m: ShaderMaterial, t: WebGLRenderTarget) => {
    quad.material = m;
    renderer.setRenderTarget(t);
    renderer.render(scene, camera);
  };

  return {
    name: "streaks",
    materials: [bright, smear],
    render({ color }) {
      bright.uniforms.tColor.value = color;
      draw(bright, ping);
      let from = ping;
      let to = pong;
      for (const step of STREAKS.steps) {
        smear.uniforms.tInput.value = from.texture;
        smear.uniforms.uStep.value = step;
        draw(smear, to);
        [from, to] = [to, from];
      }
      return from.texture;
    },
    resize(width, height) {
      const w = Math.max(1, Math.ceil(width / 2));
      const h = Math.max(1, Math.ceil(height / 4));
      ping.setSize(w, h);
      pong.setSize(w, h);
      bright.uniforms.uTexel.value.set(1 / width, 1 / height);
      smear.uniforms.uTexelX.value = 1 / w;
    },
    dispose() {
      ping.dispose();
      pong.dispose();
      bright.dispose();
      smear.dispose();
      quad.geometry.dispose();
    },
  };
}
