import type { Object3D } from "three";
import { lap } from "../../content";
import { isLight, type Tier } from "../tier";
import { buildDots, inked } from "./dots";

/* The timing tower in Sector 2: a row for each part of the lap, in lap order, with who gains there and how
   much, as the recording found them. They light one by one as the laps run. A gain is in its driver's colour, as
   on the screen beside it; a part too close to call is plain. */

/** `color`: the one who gains there; none when it's too close to call. */
export type Row = { name: string; says: string; color?: string };
/** How many rows the tower has, and one's face in metres. */
export const ROWS = 8;
export const ROW: [number, number] = [1.1, 0.27];
/** From one row to the next, and how high the lowest one's foot is. */
const [STEP, FOOT] = [ROW[1] + 0.035, 0.32];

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

/** A row's picture, the shape of its face: a dot to a pixel. */
export function rowSize(tier: Tier): [number, number] {
  return isLight(tier) ? [138, 34] : [220, 54];
}

const TEXT = "#f4f1ea";
const QUIET = "rgba(244, 241, 234, 0.62)";

/** Draws the rows in particles, each a group of its own: scattered and faint until it is lit. */
export function paintTower(tower: Object3D, rows: Row[], tier: Tier) {
  const [w, h] = rowSize(tier);
  const family = getComputedStyle(document.body).fontFamily;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [w, h];
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const paint = () =>
    rows.slice(0, ROWS).flatMap((row, i) => {
      ctx.clearRect(0, 0, w, h);
      // The part on the first line, who gains beneath it, both after a bar in their colour: a row is narrow and
      // seen at an angle, so the two can't share a line.
      const x = h * 0.3;
      ctx.fillStyle = row.color ?? "rgba(244, 241, 234, 0.25)";
      ctx.fillRect(0, h * 0.06, h * 0.1, h * 0.88);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = row.color ? TEXT : QUIET;
      ctx.font = `700 ${Math.round(h * 0.38)}px ${family}`;
      ctx.fillText(row.name, x, h * 0.3, w - x * 1.2);
      ctx.fillStyle = row.color ?? QUIET;
      ctx.font = `600 ${Math.round(h * 0.34)}px ${family}`;
      ctx.fillText(row.says, x, h * 0.75, w - x * 1.2);
      const y = FOOT + (ROWS - i - 0.5) * STEP;
      return inked(ctx.getImageData(0, 0, w, h), ROW[0] / w, i, 1.5).map((d) => ({ ...d, at: [d.at[0], d.at[1] + y, 0] as [number, number, number] }));
    });
  const dots = buildDots("tower", paint(), { dim: 0.12, loose: 0.07, read: true });
  tower.add(dots.points);

  // The rows' words in the site's own typeface, repainted once it's ready (and reported at the next light()).
  let repainted = false;
  void document.fonts?.load(`700 40px ${family}`).then(() => {
    dots.put(paint());
    repainted = true;
  });

  let shown = -1;
  return {
    /** Lights the top `n` rows and lets the rest drift. True if any changed. */
    light(n: number): boolean {
      const changed = repainted || n !== shown;
      repainted = false;
      shown = n;
      dots.light((i) => Number(i < n), undefined);
      return changed;
    },
    dispose() {
      dots.points.removeFromParent();
      dots.points.geometry.dispose();
      (dots.points.material as { dispose(): void }).dispose();
    },
  };
}

export type Tower = ReturnType<typeof paintTower>;
