import { AudioProcessor } from "@audiorective/core";
import { WARP } from "../look/warp";
import type { Cue } from "./cues";
import { engineCutoff } from "./engine-mix";
import { LEVELS, sampleFor, type SoundName } from "./files";

/* The lap's moments and the interface's clicks: files, each played by nodes built for it and let go when it ends. */

/** The shortest time between two of the same moment, seconds: a sector line no oftener than the warp
    fires; a screen's shutter often enough for each of a steady pass through the pit lane (about 0.4 s apart),
    not so often that scrolling to and fro at a screen rattles it; the rest at most once a second. */
const GAP: Record<Cue, number> = { sector: WARP.cooldown, verdict: 1, garage: 0.2, finish: 1, light: 0.15, launch: 1, drop: 0.5 };

/** The silence an MP3 begins with once unpacked, seconds: skipped, so that a sound comes with what it is for. */
const LEAD = 0.024;

export type Tap = "click" | "open" | "close";

/** One sound playing: its file, its envelope, and what turns it down from outside as it plays. */
type Voice = { cue: Cue | Tap; env: GainNode; fader: GainNode; source: AudioBufferSourceNode };

/** The lap's moments (each sector line, the scam verdict, the projects' screens, the landing, the finish) and the
    interface's quiet sounds. One whose file hasn't come yet is not heard. */
export class Sfx extends AudioProcessor {
  private readonly _out: GainNode;
  private readonly _last: Partial<Record<Cue, number>> = {};
  private readonly _samples: Partial<Record<SoundName, AudioBuffer>> = {};
  /** What is still sounding. */
  private readonly _live = new Set<Voice>();

  constructor(ctx: BaseAudioContext) {
    const out = new GainNode(ctx, { gain: 1 });
    super(ctx, () => ({}));
    this._out = out;
  }

  get output(): AudioNode {
    return this._out;
  }
  /** Moments still sounding. */
  get voices(): number {
    return this._live.size;
  }

  /** Takes a file, to play from now on. */
  load(name: SoundName, buffer: AudioBuffer): void {
    this._samples[name] = buffer;
  }

  /** Sounds `cue` at `strength` (0–1), unless the same moment sounded less than its gap ago. `index` is which
      project's screen has come round. Returns whether it played. */
  play(cue: Cue, strength = 1, index = 0): boolean {
    const now = this.context.currentTime;
    const name = sampleFor(cue, index, (n) => !!this._samples[n]);
    const last = this._last[cue];
    if (!name || (last !== undefined && now - last < GAP[cue])) return false;
    this._last[cue] = now;
    // The V10 is heard through the wall it is behind.
    return this._voice(cue, name, Math.max(0, Math.min(1, strength)), name === "v10-launch" ? engineCutoff(1) : undefined);
  }

  /** A tick for a button or link, a chirp up as a sheet opens and down as it closes. Returns whether it played. */
  tap(kind: Tap): boolean {
    return this._voice(kind, `site-${kind}`, 1);
  }

  /** Fades out what is still sounding of `cue`, or of everything: a launch the visitor has scrolled back from, or
      whatever would otherwise wait, half played, for sound to be turned on again. */
  hush(cue?: Cue): void {
    const now = this.context.currentTime;
    for (const v of this._live) {
      if (cue && v.cue !== cue) continue;
      const g = v.env.gain;
      const level = g.value;
      g.cancelScheduledValues(now);
      g.setValueAtTime(level, now);
      g.linearRampToValueAtTime(0, now + 0.15);
      v.source.stop(now + 0.16);
    }
  }

  /** Turns what is still sounding of `cue` to `level` (0–1): all the way down, it stops. */
  fade(cue: Cue, level: number): void {
    const now = this.context.currentTime;
    for (const v of this._live) {
      if (v.cue !== cue) continue;
      const g = v.fader.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.setTargetAtTime(level, now, 0.12);
      if (level === 0) v.source.stop(now + 0.9);
    }
  }

  private _voice(cue: Cue | Tap, name: SoundName, strength: number, cutoff?: number): boolean {
    const buffer = this._samples[name];
    if (!buffer) return false;
    const env = new GainNode(this.context, { gain: strength * (LEVELS[name] ?? 0) });
    const fader = new GainNode(this.context, { gain: 1 });
    const source = new AudioBufferSourceNode(this.context, { buffer });
    env.connect(fader).connect(this._out);
    if (cutoff) {
      const [a, b] = [0.5, 0.9].map((Q) => new BiquadFilterNode(this.context, { type: "lowpass", Q, frequency: cutoff }));
      source.connect(a).connect(b).connect(env);
    } else source.connect(env);
    const v: Voice = { cue, env, fader, source };
    this._live.add(v);
    source.onended = () => {
      source.disconnect();
      env.disconnect();
      fader.disconnect();
      this._live.delete(v);
    };
    source.start(0, LEAD);
    return true;
  }
}
