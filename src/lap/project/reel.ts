import { type Camera, Vector3 } from "three";
import { Sequence, viewAt, type Form, type Manifest } from "../../sequence";
import type { Vec3 } from "../keyframes";
import { PROJECTS, indexOf, runOf } from "./beats";
import { between, cornersOf, matrixTo, roomFor, type Quad } from "./quad";

/* A project's recording, played by the scroll: it comes forward from the screen behind the car until it is all there is
   to see, plays through, and goes up off the page as the next words come. */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (k: number) => k * k * (3 - 2 * k);
/** In beats: how long before its first beat it sets off, how long after that it is forward, and how long it takes to go. */
const SETS_OFF = 0.12;
const FORWARD = 0.42;
const GOES = 0.3;

/** How far forward it is, how far gone, and how black the page is behind it, `u` beats into the page. */
export function reelAt(id: string, u: number): { forward: number; gone: number; black: number } {
  const [run, end] = runOf(id);
  const forward = ease(clamp01((u - run + SETS_OFF) / (SETS_OFF + FORWARD)));
  const gone = clamp01((u - end + GOES) / GOES);
  return { forward: u > end ? 1 : forward, gone, black: u >= end ? 0 : forward * (1 - ease(gone)) };
}

/** Which of its frames shows: each beat plays its own moment through, and holds its last frame a little. */
export function reelFrame(id: string, u: number, form: Pick<Form, "moments">): number {
  const [run, end] = runOf(id);
  const { k } = PROJECTS[indexOf(id)];
  const i = Math.min(end - run - 1, Math.max(0, Math.floor(u - run)));
  const [a, b] = form.moments[k < 0 ? i : k];
  // It is forward before it plays on from what the screen showed.
  const lead = i === 0 ? FORWARD / 2 : 0;
  const share = clamp01((u - run - i - lead) / (0.8 - lead));
  return a + Math.round(share * (b - a - 1));
}

export function createReelStage(id: string, base: string) {
  const el = document.querySelector<HTMLElement>("[data-reel]")!;
  const canvas = el.querySelector("canvas")!;
  const name = el.dataset.reel!;
  let sequence: Sequence | undefined;
  let room = { x: 0, y: 0, w: 1, h: 1 };
  let manifest: Manifest | undefined;
  let asked = false;
  let was = "";

  function lay() {
    if (!manifest) return;
    // Laid out from here on, seen or not: its size is measured.
    el.hidden = false;
    const [w, h] = [document.documentElement.clientWidth, innerHeight];
    const tall = w < h;
    const which = tall && manifest.phone ? "phone" : "desktop";
    const form = manifest[which]!;
    const css = getComputedStyle(document.documentElement);
    const rem = parseFloat(css.fontSize);
    const head = parseFloat(css.getPropertyValue("--hud-h")) * rem;
    const foot = parseFloat(css.getPropertyValue("--map-h")) * rem;
    room = roomFor(form, { w, h, head: head + (tall ? 0 : 8), foot: foot + (tall ? 0.34 * h : 7.5 * rem) });
    canvas.style.width = `${room.w}px`;
    canvas.style.height = `${room.h}px`;
    document.documentElement.style.setProperty("--reel", `${room.w}px`);
    if (!sequence || sequence.form !== form) {
      sequence = new Sequence(canvas, name, which, form);
      sequence.load();
    } else sequence.resize();
    was = "";
  }
  addEventListener("resize", lay);

  return {
    /** Fetches it, once. */
    load() {
      if (asked) return;
      asked = true;
      fetch(`${base}sequences/${name}/manifest.json`)
        .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : Promise.reject(new Error(String(r.status)))))
        .then((m) => ((manifest = m), lay()))
        .catch((e: unknown) => {
          console.warn(`The ${name} recording didn't load.`, e);
          asked = false;
        });
    },
    /** Shows it as it is `u` beats in, coming from the screen whose corners those are. */
    update(u: number, corners: Vec3[], camera: Camera, size: [number, number]): void {
      const { forward, gone } = reelAt(id, u);
      const shows = forward > 0 && gone < 1 && sequence !== undefined;
      const seen = shows ? "visible" : "hidden";
      if (el.style.visibility !== seen) el.style.visibility = seen;
      if (!shows) return;
      const key = `${forward.toFixed(4)} ${gone.toFixed(4)}`;
      if (key !== was || forward < 1) {
        was = key;
        const from = corners.map((c) => {
          const p = new Vector3(...c).project(camera);
          return [((p.x + 1) / 2) * size[0], ((1 - p.y) / 2) * size[1]];
        }) as Quad;
        const to = cornersOf({ ...room, y: room.y - ease(gone) * (room.y + room.h + 40) });
        canvas.style.transform = matrixTo(room.w, room.h, forward < 1 ? between(from, to, forward) : to);
        // It is the screen's own picture until it leaves the wall.
        canvas.style.opacity = String(clamp01(forward / 0.04));
      }
      const { form } = sequence!;
      const f = reelFrame(id, u, form);
      sequence!.seek(f / (form.frames - 1), viewAt(form, f));
    },
    get state() {
      return { shown: el.style.visibility === "visible", forward: was ? Number(was.split(" ")[0]) : 0 };
    },
  };
}
