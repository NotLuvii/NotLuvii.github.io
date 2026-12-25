import { type Group, Mesh, type ShaderMaterial, type Texture } from "three";
import { lap } from "../../content";
import { countsAt, frameUrl, loadOrder, viewAt, type Form, type Manifest } from "../../sequence";
import { chapterAt } from "../chapters";
import { createReel, type Reel } from "../reel";
import { canvasSize, coverRect, READING, screenFrame, type ToolStop } from "../screens";
import type { Tier } from "../tier";
import { pictureTexture } from "./led";
import { paintTower, rowsLit, towerRows, type Row, type Tower } from "./tower";
import { createUnpacker } from "./unpack";

/* The recordings on the lap's screens, in a chunk of their own after the first chapter's parts: each tool on
   the LED wall of its set, and the pit lane's three on one that moves between them. Each plays across its chapter's
   reading window, scrubbed by the lap. A recording's frames load only while the reader is within one chapter
   of it, and are let go two chapters away; a screen shows the nearest frame it has, or stays dark. They are
   unpacked by a worker, just ahead of the reader (reel.ts), and a screen's texture is uploaded only when what it
   shows changes. */

export type ScreenState = { frame: number; loaded: number; frames: number; drawn: number; counts?: { car: number; bus: number; truck: number } };

/** Frames fetched at once per recording. */
const CONCURRENCY = 6;
const TOOLS: { stop: ToolStop; name: string }[] = [
  { stop: "f1-simulator", name: "f1" },
  { stop: "lap-delta", name: "delta" },
  { stop: "vehicle-counter", name: "traffic" },
  { stop: "pit-lane", name: "pit" },
];

type Screen = {
  stop: ToolStop;
  name: string;
  index: number;
  face: ShaderMaterial;
  texture?: Texture;
  reel: Reel<ImageBitmap>;
  form?: Form;
  manifest?: Promise<void>;
  files: (Blob | undefined)[];
  /** Stops what is still being fetched. */
  halt?: AbortController;
  ready: boolean[];
  /** Bumped when the frames are let go: a load that finishes after that is dropped. */
  generation: number;
  loading: boolean;
  shown: number;
  drawn: number;
};

export function createScreens(world: Group, tier: Tier, base: string) {
  const stops = lap.stops.map((s) => s.id as string);
  // The timing tower beside Sector 2's screen, painted once its recording says who gained where.
  const towerStop = stops.indexOf("lap-delta");
  let tower: { rows: Row[]; paint: Tower; lit: number } | undefined;
  let found: Row[] | undefined;
  const screens: Screen[] = [];
  const unpacker = createUnpacker();
  /** The tower needs both its model and what the recording found, in whichever order they come. */
  function raiseTower() {
    const prop = found && !tower ? world.getObjectByName("tower-row-0")?.parent : undefined;
    if (found && prop) tower = { rows: found, paint: paintTower(prop, found, tier), lit: -1 };
  }

  function addScreen(t: (typeof TOOLS)[number]) {
    const mesh = world.getObjectByName(`screen:${t.stop}`);
    if (!(mesh instanceof Mesh)) return;
    const s: Screen = { ...t, index: stops.indexOf(t.stop), face: mesh.material as ShaderMaterial, reel: createReel((f) => open(s, f)), files: [], ready: [], generation: 0, loading: false, shown: -1, drawn: 0 };
    screens.push(s);
  }
  const size = canvasSize(tier);
  function open(s: Screen, f: number): Promise<ImageBitmap> {
    const form = s.form!;
    const frame: [number, number] = [form.width, form.height];
    return unpacker.unpack({ file: s.files[f]!, frame, view: coverRect(frame, viewAt(form, f), size[0] / size[1]), size });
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
        if (s.stop === "lap-delta" && r?.rows && r.colours) {
          found = towerRows({ rows: r.rows, colours: r.colours, drivers: r.drivers ?? [] });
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
      s.files = new Array(form.frames);
      s.ready = new Array(form.frames).fill(false);
      const stop = (s.halt = new AbortController());
      const queue = loadOrder(form.frames);
      const next = async (): Promise<void> => {
        const i = queue.shift();
        if (i === undefined || generation !== s.generation) return;
        const file = await fetch(`${base}${frameUrl(s.name, "desktop", i)}`, { signal: stop.signal })
          .then((r) => (r.ok ? r.blob() : undefined))
          .catch(() => undefined);
        if (generation !== s.generation) return;
        s.files[i] = file;
        s.ready[i] = !!file;
        return next();
      };
      for (let k = 0; k < CONCURRENCY; k++) void next();
    });
  }

  /** Lets a recording's frames go: what's in flight stops, what's in is dropped. The screen keeps its picture. */
  function release(s: Screen) {
    if (!s.loading) return;
    s.generation++;
    s.loading = false;
    s.halt?.abort();
    s.reel.clear();
    s.files = [];
    s.ready = [];
  }

  function draw(s: Screen, frame: number, picture: ImageBitmap) {
    if (s.texture) s.texture.image = picture;
    else s.face.uniforms.map.value = s.texture = pictureTexture(picture, `recording:${s.name}`);
    s.texture.needsUpdate = true;
    s.shown = frame;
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
        const want = index < s.index ? 0 : index > s.index ? form.frames - 1 : screenFrame(s.stop, local, form);
        const next = s.reel.want(want, s.ready);
        if (!next) continue;
        draw(s, next.frame, next.picture);
        changed = true;
      }
      if (tower) {
        const n = tower.rows.length;
        tower.lit = index < towerStop ? 0 : index > towerStop ? n : rowsLit(local, READING["lap-delta"], n);
        if (tower.paint.light(tower.lit)) changed = true;
      }
      return changed;
    },
    /** The tower's rows and how many are lit (null until the recording says what it found). */
    tower(): { rows: Row[]; lit: number } | null {
      return tower ? { rows: tower.rows, lit: tower.lit } : null;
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
        s.texture?.dispose();
      }
      unpacker.dispose();
      tower?.paint.dispose();
    },
  };
}

export type Screens = ReturnType<typeof createScreens>;
