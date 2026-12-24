import { CanvasTexture, LinearFilter, Mesh, MeshBasicMaterial, type Object3D, SRGBColorSpace } from "three";
import { lap } from "../../content";
import { isLight, type Tier } from "../tier";
import { dissolve } from "./air";

/* The timing tower in Sector 2: a row for each part of the lap, in lap order, with who gains there and how
   much, as the recording found them. They light one by one as the laps run. A gain is in its driver's colour, as
   on the screen beside it; a part too close to call is plain. */

/** `color`: the one who gains there; none when it's too close to call. */
export type Row = { name: string; says: string; color?: string };
/** How many rows the tower has, and one's face in metres. */
export const ROWS = 8;
export const ROW: [number, number] = [1.1, 0.27];

/** The parts of the lap, in order. A driver's code is the start of their surname, as in the timing. */
export function towerRows(result: { rows: { name: string; gain: string; who: string | null }[]; drivers: string[]; colours: string[] }): Row[] {
  const second = result.drivers[1]?.split(" ").at(-1)?.slice(0, 3).toUpperCase();
  return result.rows.map((r) => (r.who ? { name: r.name, says: `${r.who} ${r.gain}`, color: result.colours[r.who === second ? 1 : 0] } : { name: r.name, says: lap.tower.close, color: undefined }));
}

/** Rows lit at the chapter's local progress: none before the window, all by its end, top down. */
export function rowsLit(local: number, window: [number, number], n: number): number {
  const f = Math.min(1, Math.max(0, (local - window[0]) / (window[1] - window[0])));
  // The nudge keeps a share that is a whole row short only by rounding (0.4999…) from losing that row.
  return Math.min(n, Math.floor(f * n + 1e-6));
}

/** A row's canvas, the shape of its face. Half size on low. */
export function rowSize(tier: Tier): [number, number] {
  return isLight(tier) ? [256, 63] : [512, 126];
}

const TEXT = "#f4f1ea";
const QUIET = "rgba(244, 241, 234, 0.62)";
const DARK = "#04070f";

export function paintTower(tower: Object3D, rows: Row[], tier: Tier) {
  const [w, h] = rowSize(tier);
  const family = getComputedStyle(document.body).fontFamily;
  const faces: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; texture: CanvasTexture; lit: boolean | undefined }[] = [];
  for (let i = 0; i < rows.length; i++) {
    const mesh = tower.getObjectByName(`tower-row-${i}`);
    if (!(mesh instanceof Mesh)) continue;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const texture = new CanvasTexture(canvas);
    texture.name = `tower-row:${i}`;
    texture.colorSpace = SRGBColorSpace;
    // The faces are mapped as glTF maps them: v = 0 at the picture's top.
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    (mesh.material as { dispose?: () => void }).dispose?.();
    mesh.material = dissolve(new MeshBasicMaterial({ map: texture }));
    faces[i] = { canvas, ctx, texture, lit: undefined };
  }

  function paint(i: number, lit: boolean) {
    const f = faces[i];
    if (!f) return;
    const { ctx } = f;
    const row = rows[i];
    ctx.fillStyle = DARK;
    ctx.fillRect(0, 0, w, h);
    if (lit) {
      // The part on the first line, who gains beneath it, both after a bar in their colour: a row is narrow and
      // seen at an angle, so the two can't share a line.
      const x = h * 0.3;
      ctx.fillStyle = row.color ?? "rgba(244, 241, 234, 0.25)";
      ctx.fillRect(0, h * 0.06, h * 0.1, h * 0.88);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = row.color ? TEXT : QUIET;
      ctx.font = `700 ${Math.round(h * 0.36)}px ${family}`;
      ctx.fillText(row.name, x, h * 0.32, w - x * 1.2);
      ctx.fillStyle = row.color ?? QUIET;
      ctx.font = `600 ${Math.round(h * 0.3)}px ${family}`;
      ctx.fillText(row.says, x, h * 0.74, w - x * 1.2);
    }
    f.texture.needsUpdate = true;
    f.lit = lit;
  }

  // The rows' words in the site's own typeface, repainted once it's ready (and reported at the next light()).
  let repainted = false;
  void document.fonts?.load(`700 40px ${family}`).then(() => {
    for (let i = 0; i < faces.length; i++)
      if (faces[i]?.lit) {
        paint(i, true);
        repainted = true;
      }
  });

  return {
    /** Lights the top `n` rows and darkens the rest, repainting only the rows that change. True if any did. */
    light(n: number): boolean {
      let changed = repainted;
      repainted = false;
      for (let i = 0; i < faces.length; i++) {
        const lit = i < n;
        if (faces[i] && faces[i].lit !== lit) {
          paint(i, lit);
          changed = true;
        }
      }
      return changed;
    },
    dispose() {
      for (const f of faces) f?.texture.dispose();
    },
  };
}

export type Tower = ReturnType<typeof paintTower>;
