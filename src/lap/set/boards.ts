import type { Project } from "../../content";
import { PROJECTS } from "../projects";

/* The pit lane's boards: each project drawn as what it does, in lamps. The words are the page's own (the
   panel beside the board has them in full); nothing here states a figure the page doesn't. */

type Ctx = CanvasRenderingContext2D;
export const BOARD: [number, number] = [1024, 640];
const INK = "#f4f1ea";

/** A run of numbers that looks measured and is always the same: a curve to draw, not data. */
const wave = (i: number, seed: number) => Math.sin(i * 0.31 + seed) * 0.5 + Math.sin(i * 0.83 + seed * 2.3) * 0.28 + Math.sin(i * 1.9 + seed * 5.1) * 0.14;

function curve(c: Ctx, x: number, y: number, w: number, h: number, seed: number, rise: number) {
  c.beginPath();
  for (let i = 0; i <= 64; i++) {
    const v = wave(i, seed) * 0.5 + (i / 64 - 0.5) * rise;
    c.lineTo(x + (w * i) / 64, y + h * (0.5 - v * 0.5));
  }
}

/** What each project's board shows, by its title. */
const PICTURES: Record<string, (c: Ctx, x: number, y: number, w: number, h: number, hue: string, family: string) => void> = {
  "Immensa inquiry app"(c, x, y, w, h, hue, family) {
    // The form's five questions, from the summary.
    const rows = ["Part", "Material", "Files", "Criticality", "Testing"];
    rows.forEach((r, i) => {
      const top = y + (h / rows.length) * i;
      c.fillStyle = INK;
      c.font = `600 ${h * 0.1}px ${family}`;
      c.fillText(r, x, top + h * 0.12);
      c.fillStyle = hue;
      c.fillRect(x + w * 0.42, top + h * 0.045, w * (0.58 - ((i * 7) % 5) * 0.06), h * 0.08);
    });
  },
  StockPredict(c, x, y, w, h, hue) {
    for (let i = 0; i < 26; i++) {
      const v = (k: number) => 0.5 - (wave(k, 1.2) * 0.35 + (k / 26 - 0.5) * 0.7) * 0.6;
      const a = y + h * v(i);
      const b = y + h * v(i + 1);
      c.fillStyle = b < a ? INK : hue;
      const cx = x + (w * 0.72 * i) / 26;
      c.fillRect(cx, Math.min(a, b), w * 0.016, Math.max(6, Math.abs(a - b)));
      c.fillRect(cx + w * 0.0065, Math.min(a, b) - h * 0.05, w * 0.003, Math.abs(a - b) + h * 0.1);
    }
    // The prediction, dashed on from the last price.
    c.strokeStyle = hue;
    c.lineWidth = 7;
    c.setLineDash([18, 14]);
    c.beginPath();
    const end = y + h * (0.5 - (wave(26, 1.2) * 0.35 + 0.35) * 0.6);
    c.moveTo(x + w * 0.74, end);
    c.lineTo(x + w, end - h * 0.16);
    c.stroke();
    c.setLineDash([]);
  },
  "Music stem separator"(c, x, y, w, h, hue, family) {
    ["Vocals", "Drums", "Bass", "Other"].forEach((name, r) => {
      const mid = y + (h / 4) * (r + 0.5);
      c.fillStyle = INK;
      c.font = `600 ${h * 0.085}px ${family}`;
      c.fillText(name, x, mid + h * 0.03);
      c.fillStyle = r % 2 ? INK : hue;
      for (let i = 0; i < 70; i++) {
        const beat = r === 1 ? Math.max(0.12, 1 - (i % 9) / 5) : r === 2 ? 0.5 + 0.4 * Math.sin(i * 0.4) : Math.abs(wave(i, r * 3 + 1)) + 0.12;
        const tall = h * 0.2 * Math.min(1, beat);
        c.fillRect(x + w * 0.26 + (w * 0.74 * i) / 70, mid - tall / 2, w * 0.0062, tall);
      }
    });
  },
  "Data charting app"(c, x, y, w, h, hue) {
    c.strokeStyle = INK;
    c.globalAlpha = 0.35;
    c.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      c.beginPath();
      c.moveTo(x, y + (h * i) / 4);
      c.lineTo(x + w, y + (h * i) / 4);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.lineWidth = 9;
    c.strokeStyle = hue;
    const pts = Array.from({ length: 9 }, (_, i) => [x + (w * i) / 8, y + h * (0.55 - wave(i * 3, 4) * 0.4 - (i / 8 - 0.5) * 0.3)] as const);
    c.beginPath();
    for (const [px, py] of pts) c.lineTo(px, py);
    c.stroke();
    c.fillStyle = INK;
    for (const [px, py] of pts) {
      c.beginPath();
      c.arc(px, py, 15, 0, 7);
      c.fill();
    }
  },
  "Monitoring and reporting dashboards"(c, x, y, w, h, hue, family) {
    // The summary's own figure.
    c.fillStyle = INK;
    c.font = `800 ${h * 0.62}px ${family}`;
    c.fillText("40%", x - h * 0.03, y + h * 0.56);
    c.font = `600 ${h * 0.11}px ${family}`;
    c.fillText("less troubleshooting effort", x, y + h * 0.76);
    c.strokeStyle = hue;
    c.lineWidth = 8;
    curve(c, x, y + h * 0.8, w, h * 0.22, 2.4, -0.9);
    c.stroke();
  },
  "Sensor management system"(c, x, y, w, h, hue) {
    // A wall of sensors, one of them asking for attention.
    const [cols, rows] = [12, 6];
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < cols; i++) {
        const fault = r === 2 && i === 8;
        c.globalAlpha = fault ? 1 : 0.35 + 0.5 * Math.abs(wave(i + r * 5, 3));
        c.fillStyle = fault ? INK : hue;
        const size = Math.min(w / cols, h / rows) * (fault ? 0.86 : 0.62);
        c.fillRect(x + (w * (i + 0.5)) / cols - size / 2, y + (h * (r + 0.5)) / rows - size / 2, size, size);
      }
    c.globalAlpha = 1;
  },
};

/** Paints one project's board: what it does. Its name stands beside it, on the page. */
export function paintBoard(canvas: HTMLCanvasElement, p: Project, hue: string, family: string): void {
  const [w, h] = [canvas.width, canvas.height];
  const c = canvas.getContext("2d")!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = "#050308";
  c.fillRect(0, 0, w, h);
  const pad = w * 0.06;
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  PICTURES[p.title]?.(c, pad, pad * 1.4, w - pad * 2, h - pad * 2.8, hue, family);
}

/** The projects with a board of their own, in lap order: every one but the first, which has the big screen. */
export const boardProjects = () => PROJECTS.slice(1);
