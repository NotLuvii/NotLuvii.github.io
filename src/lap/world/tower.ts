import { CanvasTexture, LinearFilter, Mesh, MeshBasicMaterial, type Object3D, SRGBColorSpace } from "three";
import { lap } from "../../content";
import type { Tier } from "../tier";

/* The timing tower in Sector 2: its ten rows list, top down, the skills the recorded resume shares and then
   those it's missing, as the recording found them. They light one by one as the reader passes. A shared
   row reads in the signal colour, a missing one dim with a hollow marker, an unlit one dark. No positions,
   no gaps, no broadcast styling: a list of skills, not a race. */

export type Row = { skill: string; shared: boolean };

/** Top down: the skills the recorded resume shares, in the manifest's order, then those it's missing. */
export function towerRows(result: { matched: string[]; missing: string[] }): Row[] {
  return [...result.matched.map((skill) => ({ skill, shared: true })), ...result.missing.map((skill) => ({ skill, shared: false }))];
}

/** Rows lit at the chapter's local progress: none before the window, all by its end, top down. */
export function rowsLit(local: number, window: [number, number], n: number): number {
  const f = Math.min(1, Math.max(0, (local - window[0]) / (window[1] - window[0])));
  // The nudge keeps a share that is a whole row short only by rounding (0.4999…) from losing that row.
  return Math.min(n, Math.floor(f * n + 1e-6));
}

/** A row's canvas, the shape of its 4 × 1.3 m face. Half size on low. */
export function rowSize(tier: Tier): [number, number] {
  return tier === "low" ? [256, 83] : [512, 166];
}

const SIGNAL = "#d4ff3a";
const DARK = "#121417";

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
    mesh.material = new MeshBasicMaterial({ map: texture });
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
      // The skill on the first line, Shared or Missing beneath it, both after the marker: a row is only
      // 4 m wide and seen at an angle, so the two can't share a line.
      const pad = h * 0.28;
      const top = h * 0.37;
      const x = pad * 2.2;
      // The marker: a filled dot for a shared skill, a hollow ring for a missing one.
      ctx.beginPath();
      ctx.arc(pad, top, h * 0.1, 0, Math.PI * 2);
      if (row.shared) {
        ctx.fillStyle = SIGNAL;
        ctx.fill();
      } else {
        ctx.lineWidth = h * 0.035;
        ctx.strokeStyle = "rgba(239, 236, 228, 0.5)";
        ctx.stroke();
      }
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = row.shared ? SIGNAL : "rgba(239, 236, 228, 0.6)";
      ctx.font = `700 ${Math.round(h * 0.38)}px ${family}`;
      ctx.fillText(row.skill, x, top, w - x - pad * 0.5);
      ctx.fillStyle = row.shared ? "rgba(239, 236, 228, 0.8)" : "rgba(239, 236, 228, 0.5)";
      ctx.font = `500 ${Math.round(h * 0.2)}px ${family}`;
      ctx.fillText(row.shared ? lap.tower.shared : lap.tower.missing, x, h * 0.77);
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
