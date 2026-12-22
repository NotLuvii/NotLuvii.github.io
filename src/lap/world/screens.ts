import { CanvasTexture, Color, type Group, LinearFilter, Mesh, MeshBasicMaterial, type Object3D, SRGBColorSpace } from "three";
import { counter, lap } from "../../content";
import { countsAt, frameUrl, loadOrder, nearest, viewAt, type Form, type Manifest } from "../../sequence";
import { chapterAt } from "../chapters";
import { canvasSize, coverRect, frameAt, READING, type ToolStop } from "../screens";
import type { Tier } from "../tier";
import { paintTower, rowsLit, towerRows, type Row, type Tower } from "./tower";

/* The recordings on the lap's screens, in a chunk of their own after the first chapter's parts, each put on
   its face when that model comes (`attach`): the scam detector on
   Sector 1's screen, the resume analyzer on the screen beside Sector 2's timing tower, the vehicle counter
   on the camera bridge's strip with its running totals beside it. Each plays across its chapter's reading
   window, scrubbed by the lap. A recording's frames load only while the reader is within one chapter of
   it, and are let go two chapters away; a screen shows the nearest frame it has, or stays dark. A
   screen's canvas is redrawn, and its texture uploaded, only when what it shows changes. */

export type ScreenState = { frame: number; loaded: number; frames: number; drawn: number; counts?: { car: number; bus: number; truck: number } };

/** How brightly a screen shows: a little over white, so it reads as lit, but its bloom stays on the screen. */
const GLOW = 1.2;
/** Frames fetched at once per recording. */
const CONCURRENCY = 4;
/** The signal colour, for the strip's figures; the text colour for its words. */
const SIGNAL = "#d4ff3a";
const TEXT = "rgba(239, 236, 228, 0.74)";

const TOOLS: { stop: ToolStop; name: string; face: "screen" | "strip" }[] = [
  { stop: "scam-detection", name: "scam", face: "screen" },
  { stop: "resume-analyzer", name: "resume", face: "screen" },
  { stop: "vehicle-counter", name: "traffic", face: "strip" },
];

type Screen = {
  stop: ToolStop;
  name: string;
  face: "screen" | "strip";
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

/** The face a tool's recording plays on: the mesh named "screen" in that stop's prop, if it loaded. */
function faceOf(world: Group, stop: ToolStop): Mesh | undefined {
  let face: Mesh | undefined;
  for (const prop of world.children.filter((o: Object3D) => o.name.startsWith(`prop:${stop}:`)))
    prop.traverse((o) => {
      if (!face && o instanceof Mesh && o.name === "screen") face = o;
    });
  return face;
}

export function createScreens(world: Group, tier: Tier, base: string) {
  const stops = lap.stops.map((s) => s.id as string);
  // The timing tower beside Sector 2's screen, painted once the resume's recording says what it found.
  const towerStop = stops.indexOf("resume-analyzer");
  let tower: { rows: Row[]; paint: Tower; lit: number } | undefined;
  let found: Row[] | undefined;
  const family = getComputedStyle(document.body).fontFamily;
  const screens: Screen[] = [];
  /** The tower needs both its model and what the resume's recording found, in whichever order they come. */
  function raiseTower() {
    const prop = found && !tower ? world.getObjectByName("tower-row-0")?.parent : undefined;
    if (found && prop) tower = { rows: found, paint: paintTower(prop, found, tier), lit: -1 };
  }

  function addScreen(t: (typeof TOOLS)[number]) {
    const mesh = faceOf(world, t.stop);
    if (!mesh) return;
    const [w, h] = canvasSize(t.face, tier);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    const texture = new CanvasTexture(canvas);
    texture.name = `recording:${t.name}`;
    texture.colorSpace = SRGBColorSpace;
    // The faces are mapped as glTF maps them: v = 0 at the picture's top.
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    mesh.material = new MeshBasicMaterial({ map: texture, color: new Color(GLOW, GLOW, GLOW) });
    screens.push({ ...t, index: stops.indexOf(t.stop), canvas, ctx, texture, images: [], ready: [], generation: 0, loading: false, shown: -1, dirty: false, drawn: 0 });
  }

  /** Puts a screen on every face that has come and has none yet, and the rows on the tower. */
  function attach() {
    for (const t of TOOLS) if (!screens.some((s) => s.stop === t.stop)) addScreen(t);
    raiseTower();
  }
  attach();

  // The strip's words in the site's own typeface, redrawn once it's ready.
  void document.fonts?.load(`600 40px ${family}`).then(() => {
    for (const s of screens) if (s.face === "strip" && s.shown >= 0) s.dirty = true;
  });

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
      .catch((e: unknown) => console.warn(`The ${s.name} recording didn't load, so its screen stays dark.`, e));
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
    const blit = (dx: number, dw: number) => {
      const r = coverRect([form.width, form.height], viewAt(form, f), dw / canvas.height);
      ctx.drawImage(img, r[0] * sx, r[1] * sy, r[2] * sx, r[3] * sy, dx, 0, dw, canvas.height);
    };
    if (s.face === "screen") blit(0, canvas.width);
    else {
      // The strip: the frame at its left, 16:9 at full height, and the running totals across the rest.
      const fw = Math.round((canvas.height * 16) / 9);
      ctx.fillStyle = "#050505";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      blit(0, fw);
      const counts = countsAt(form, f);
      if (counts) {
        const h = canvas.height;
        const col = (canvas.width - fw) / 3;
        (["car", "bus", "truck"] as const).forEach((k, i) => {
          const x = fw + col * i + h * 0.28;
          ctx.textBaseline = "alphabetic";
          ctx.fillStyle = TEXT;
          ctx.font = `500 ${Math.round(h * 0.17)}px ${family}`;
          ctx.fillText(counter[k], x, h * 0.36);
          ctx.fillStyle = SIGNAL;
          ctx.font = `700 ${Math.round(h * 0.42)}px ${family}`;
          ctx.fillText(String(counts[k]), x, h * 0.8);
        });
      }
    }
    s.texture.needsUpdate = true;
    s.shown = f;
    s.dirty = false;
    s.drawn++;
  }

  return {
    /** Call when more models have joined the scene: their screens light up. */
    attach,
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
        if (t.face === "strip" && form && s!.shown >= 0) state.counts = countsAt(form, s!.shown) ?? undefined;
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
