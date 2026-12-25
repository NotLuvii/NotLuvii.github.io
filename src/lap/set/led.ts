import { BoxGeometry, CanvasTexture, Color, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Texture } from "three";
import { AIR, dissolve, VEIL } from "./air";

/* An LED wall, as stands beside a track: lamps in rows, seen when close, that turn into a picture when not.
   It burns brighter than white, so it glows, and shows in the floor. */

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying float vFacing;
  varying float vFar;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz)));
    vFar = length(mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }`;

const FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 uHue;
  uniform vec2 uLamps;
  uniform float uPower, uWipe, uOn, uSolid;
  varying vec2 vUv;
  varying float vFacing;
  varying float vFar;
  ${VEIL}
  void main() {
    vec3 c = texture2D(map, vUv).rgb;
    // The lamps, once they are big enough on screen to be told apart.
    vec2 cell = vUv * uLamps;
    float px = max(fwidth(cell.x), fwidth(cell.y));
    vec2 g = abs(fract(cell) - 0.5) * 2.0;
    float dotted = 1.0 - smoothstep(0.55, 1.0, length(g));
    c *= mix(1.0, 0.45 + 1.1 * dotted, (1.0 - smoothstep(0.18, 0.5, px)) * 0.75);
    // It comes on row by row, a bright edge leading.
    float edge = uWipe * 1.12 - vUv.y;
    float on = smoothstep(0.0, 0.02, edge);
    c = c * on + uHue * smoothstep(0.1, 0.0, abs(edge)) * step(uWipe, 0.999) * 1.5;
    c += uHue * 0.012;
    gl_FragColor = vec4(c * uPower * uOn * mix(0.35, 1.0, smoothstep(0.0, 0.5, vFacing)), uSolid * (1.0 - veil(vFar)));
    #include <colorspace_fragment>
  }`;

/** A blank texture until a picture comes. */
let dark: CanvasTexture | undefined;
function blank(): Texture {
  if (!dark) {
    const c = document.createElement("canvas");
    c.width = c.height = 4;
    c.getContext("2d")!.fillRect(0, 0, 4, 4);
    dark = new CanvasTexture(c);
  }
  return dark;
}

export function ledMaterial(hue: Color, lamps: [number, number], power = 1.5): ShaderMaterial {
  return new ShaderMaterial({
    name: "set:led",
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    uniforms: { ...AIR, map: { value: blank() }, uHue: { value: hue }, uLamps: { value: lamps }, uPower: { value: power }, uWipe: { value: 1 }, uOn: { value: 1 }, uSolid: { value: 1 } },
  });
}

const HOUSING = dissolve(new MeshStandardMaterial({ name: "set:housing", color: 0x0b0b0d, roughness: 0.5, metalness: 0.4 }));

/** A panel `w` × `h` metres, its face at the group's middle looking along +z, in a thin black frame. `name`
    names the face, so a recording finds it. */
export function ledPanel(w: number, h: number, hue: Color, name: string, o: { power?: number; pitch?: number } = {}): { group: Group; face: Mesh<PlaneGeometry, ShaderMaterial> } {
  const group = new Group();
  const pitch = o.pitch ?? 0.012;
  const geometry = new PlaneGeometry(w, h);
  // v = 0 at the picture's top, as glTF and the recordings have it.
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const face = new Mesh(geometry, ledMaterial(hue, [Math.round(w / pitch), Math.round(h / pitch)], o.power));
  face.name = name;
  const box = new Mesh(new BoxGeometry(w + 0.08, h + 0.08, 0.1), HOUSING);
  box.position.z = -0.055;
  group.add(face, box);
  return { group, face };
}

/** A canvas as a panel's picture. */
export const panelTexture = (canvas: HTMLCanvasElement, name: string): CanvasTexture => dressed(new CanvasTexture(canvas), name);
/** And an unpacked picture. */
export const pictureTexture = (picture: ImageBitmap, name: string): Texture => dressed(new Texture(picture as unknown as HTMLImageElement), name);
function dressed<T extends Texture>(t: T, name: string): T {
  t.name = name;
  t.colorSpace = SRGBColorSpace;
  t.flipY = false;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  return t;
}
