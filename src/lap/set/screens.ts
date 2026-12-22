import { type Group, Mesh, type ShaderMaterial, type CanvasTexture } from "three";
import { lap } from "../../content";
import { countsAt, frameUrl, loadOrder, nearest, viewAt, type Form, type Manifest } from "../../sequence";
import { chapterAt } from "../chapters";
import { canvasSize, coverRect, frameAt, READING, type ToolStop } from "../screens";
import type { Tier } from "../tier";
import { panelTexture } from "./led";
import { paintTower, rowsLit, towerRows, type Row, type Tower } from "./tower";

/* The recordings on the lap's screens, in a chunk of their own after the first chapter's parts: each tool on
   the LED wall of its set, and the F1 simulator's race on the pit lane's. Each plays across its chapter's
   reading window, scrubbed by the lap. A recording's frames load only while the reader is within one chapter
   of it, and are let go two chapters away; a screen shows the nearest frame it has, or stays dark. A
   screen's canvas is redrawn, and its texture uploaded, only when what it shows changes. */

export type ScreenState = { frame: number; loaded: number; frames: number; drawn: number; counts?: { car: number; bus: number; truck: number } };

/** Frames fetched at once per recording. */
const CONCURRENCY = 4;
const TOOLS: { stop: ToolStop; name: string }[] = [
  { stop: "scam-detection", name: "scam" },
  { stop: "resume-analyzer", name: "resume" },
  { stop: "vehicle-counter", name: "traffic" },
  { stop: "pit-lane", name: "f1" },
];

type Screen = {
  stop: ToolStop;
  name: string;
  index: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: CanvasTexture;
  form?: Form;
  manifest?: Promise<void>;
  images: (HTMLImageElement | undefined)[];
  ready: boolean[];
  /** Bumped when the frames are let go: a load that finishes after that is dropped. */
  generation: number;
  loading: boolean;
  shown: number;
  dirty: boolean;
  drawn: number;
};

export function createScreens(world: Group, tier: Tier, base: string) {
  const stops = lap.stops.map((s) => s.id as string);
  // The timing tower beside Sector 2's screen, painted once the resume's recording says what it found.
  const towerStop = stops.indexOf("resume-analyzer");
  let tower: { rows: Row[]; paint: Tower; lit: number } | undefined;
  let found: Row[] | undefined;
  const screens: Screen[] = [];
  /** The tower needs both its model and what the resume's recording found, in whichever order they come. */
  function raiseTower() {
    const prop = found && !tower ? world.getObjectByName("tower-row-0")?.parent : undefined;
    if (found && prop) tower = { rows: found, paint: paintTower(prop, found, tier), lit: -1 };
  }

  function addScreen(t: (typeof TOOLS)[number]) {
    const mesh = world.getObjectByName(`screen:${t.stop}`);
    if (!(mesh instanceof Mesh)) return;
    const [w, h] = canvasSize(t.stop, tier);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    const texture = panelTexture(canvas, `recording:${t.name}`);
    (mesh.material as ShaderMaterial).uniforms.map.value = texture;
    screens.push({ ...t, index: stops.indexOf(t.stop), canvas, ctx, texture, images: [], ready: [], generation: 0, loading: false, shown: -1, dirty: false, drawn: 0 });
  }

  /** Puts a screen on every face that has come and has none yet, and the rows on the tower. */
  function attach() {
    for (const t of TOOLS) if (!screens.some((s) => s.stop === t.stop)) addScreen(t);
    raiseTower();
  }
  attach();

  function fetchManifest(s: Screen) {
    s.manifest ??= fetch(`${base}sequences/${s.name}/manifest.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`${s.name} manifest: ${r.status}`);
        return r.json() as Promise<Manifest>;
      })
      .then((m) => {
        s.form = m.desktop;
        const r = m.result;
        if (s.stop === "resume-analyzer" && r?.matched && r.missing) {
          found = towerRows({ matched: r.matched, missing: r.missing });
          raiseTower();
        }
      })
      .catch((e: unknown) => {
        console.warn(`The ${s.name} recording didn't load, so its screen stays dark for now.`, e);
        // The next time its chapter comes near, it is asked for again.
        s.manifest = undefined;
      });
    return s.manifest;
  }

  function load(s: Screen) {
    if (s.loading) return;
    s.loading = true;
    const generation = s.generation;
    void fetchManifest(s).then(() => {
      const form = s.form;
      if (!form || generation !== s.generation) return;
      s.images = new Array(form.frames);
      s.ready = new Array(form.frames).fill(false);
      const queue = loadOrder(form.frames);
      const next = () => {
        const i = queue.shift();
        if (i === undefined || generation !== s.generation) return;
        const img = new Image();
        img.decoding = "async";
        s.images[i] = img;
        const done = (ok: boolean) => {
          if (generation !== s.generation) return;
          if (ok) s.ready[i] = true;
          else s.images[i] = undefined;
          next();
        };
        img.onload = () => done(true);
        img.onerror = () => done(false);
        img.src = `${base}${frameUrl(s.name, "desktop", i)}`;
      };
      for (let k = 0; k < CONCURRENCY; k++) next();
    });
  }

  /** Lets a recording's frames go: what's in flight stops, what's in is dropped. The canvas keeps its picture. */
  function release(s: Screen) {
    if (!s.loading) return;
    s.generation++;
    s.loading = false;
    for (const img of s.images) if (img && !img.complete) img.src = "";
    s.images = [];
    s.ready = [];
  }

  function draw(s: Screen, f: number) {
    const form = s.form!;
    const img = s.images[f]!;
    const { canvas, ctx } = s;
    const sx = img.naturalWidth / form.width || 1;
    const sy = img.naturalHeight / form.height || 1;
    const { width: w, height: h } = canvas;
    const r = coverRect([form.width, form.height], viewAt(form, f), w / h);
    ctx.drawImage(img, r[0] * sx, r[1] * sy, r[2] * sx, r[3] * sy, 0, 0, w, h);
    s.texture.needsUpdate = true;
    s.shown = f;
    s.dirty = false;
    s.drawn++;
  }

  return {
    /** Moves the screens to lap progress t: loads or lets go of frames by distance, and draws a frame that
        changed. True when a texture changed, so the lap draws. */
    update(t: number): boolean {
      const { index, local } = chapterAt(t);
      let changed = false;
      for (const s of screens) {
        const away = Math.abs(index - s.index);
        if (away <= 1) load(s);
        else release(s);
        const form = s.form;
        if (!form || !s.ready.length) continue;
        const want = index < s.index ? 0 : index > s.index ? form.frames - 1 : frameAt(local, READING[s.stop], form.frames);
        const f = nearest(s.ready, want);
        if (f < 0 || (f === s.shown && !s.dirty)) continue;
        draw(s, f);
        changed = true;
      }
      if (tower) {
        const n = tower.rows.length;
        tower.lit = index < towerStop ? 0 : index > towerStop ? n : rowsLit(local, READING["resume-analyzer"], n);
        if (tower.paint.light(tower.lit)) changed = true;
      }
      return changed;
    },
    /** The tower's rows and how many are lit (null until the resume's recording says what it found). */
    tower(): { rows: Row[]; lit: number } | null {
      return tower ? { rows: tower.rows, lit: tower.lit } : null;
    },
    /** Redraws every screen's picture at the next update (after the GPU context comes back). */
    refresh() {
      for (const s of screens) if (s.shown >= 0) s.dirty = true;
    },
    state(): Record<ToolStop, ScreenState> {
      const out = {} as Record<ToolStop, ScreenState>;
      for (const t of TOOLS) {
        const s = screens.find((s) => s.stop === t.stop);
        const form = s?.form;
        const state: ScreenState = { frame: s?.shown ?? -1, loaded: s?.ready.filter(Boolean).length ?? 0, frames: form?.frames ?? 0, drawn: s?.drawn ?? 0 };
        if (form?.counts && s!.shown >= 0) state.counts = countsAt(form, s!.shown) ?? undefined;
        out[t.stop] = state;
      }
      return out;
    },
    dispose() {
      for (const s of screens) {
        release(s);
        s.texture.dispose();
      }
      tower?.paint.dispose();
    },
  };
}

export type Screens = ReturnType<typeof createScreens>;
