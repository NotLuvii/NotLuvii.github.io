import { AudioProcessor } from "@audiorective/core";
import { WARP } from "../look/warp";
import { rng } from "../random";
import type { Cue } from "./cues";
import { sampleFor, type SoundName } from "./files";
import { midiHz } from "./mix";

/* The lap's moments and the interface's clicks: one-shot nodes built per call and let go when they end. Each
   moment is synthesized as it happens, or played from Luvneet's recording of it once that has loaded. */

/** A second of seeded white noise, shared by every noisy sound in a context. */
function noise(ctx: BaseAudioContext): AudioBuffer {
  const next = rng(23);
  const b = new AudioBuffer({ numberOfChannels: 1, length: ctx.sampleRate, sampleRate: ctx.sampleRate });
  b.getChannelData(0).forEach((_, i, a) => (a[i] = next() * 2 - 1));
  return b;
}

/** The shortest time between two of the same moment, seconds: a sector line no oftener than the warp
    fires; a screen's shutter often enough for each of a steady pass through the pit lane (about 0.4 s apart),
    not so often that scrolling to and fro at a screen rattles it; the rest at most once a second. */
const GAP: Record<Cue, number> = { lights: 1, sector: WARP.cooldown, verdict: 1, garage: 0.2, finish: 1, light: 0.15, launch: 1, drop: 0.5, downshift: 1 };

/** One sound being built: its sources (it is let go when the last ends), its envelope, and what turns it down from
    outside as it plays. */
type Voice = { cue: Cue; at: number; env: GainNode; fader: GainNode; sources: AudioScheduledSourceNode[] };

/** The lap's moments: the start lights, each sector line, the scam verdict, the projects' screens, the finish.
    Each plays through the master, with a little of it sent to the room. */
export class Sfx extends AudioProcessor {
  private readonly _out: GainNode;
  private readonly _send: GainNode;
  private readonly _noise: AudioBuffer;
  private readonly _last: Partial<Record<Cue, number>> = {};
  private readonly _samples: Partial<Record<SoundName, AudioBuffer>> = {};
  /** What is still sounding. */
  private readonly _live = new Set<Voice>();

  constructor(ctx: BaseAudioContext) {
    const out = new GainNode(ctx, { gain: 0.32 });
    // Each voice sets its own send (0.2, the finish 0.5); this bus passes them on as they are.
    const send = new GainNode(ctx, { gain: 1 });
    super(ctx, () => ({}));
    this._out = out;
    this._send = send;
    this._noise = noise(ctx);
  }

  get output(): AudioNode {
    return this._out;
  }
  /** What the moments send to the room. */
  get send(): AudioNode {
    return this._send;
  }
  /** Moments still sounding. */
  get voices(): number {
    return this._live.size;
  }

  /** Takes the recording of a moment, to play from now on. */
  load(name: SoundName, buffer: AudioBuffer): void {
    this._samples[name] = buffer;
  }

  /** Sounds `cue` at `strength` (0–1), unless the same moment sounded less than its gap ago. `index` is which
      project's screen has come round. Returns whether it played: a downshift is only ever a recording. */
  play(cue: Cue, strength = 1, index = 0): boolean {
    const now = this.context.currentTime;
    const name = sampleFor(cue, index);
    const sample = name && this._samples[name];
    if (!sample && cue === "downshift") return false;
    const last = this._last[cue];
    if (last !== undefined && now - last < GAP[cue]) return false;
    this._last[cue] = now;
    const v = this._voice(cue, now, cue === "finish" ? 0.5 : 0.2);
    const k = Math.max(0, Math.min(1, strength));
    if (sample) this._sample(v, sample, k);
    else if (cue !== "downshift") this[cue](v, k);
    this._launch(v);
    return true;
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
      for (const s of v.sources) s.stop(now + 0.16);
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
      if (level === 0) for (const s of v.sources) s.stop(now + 0.9);
    }
  }

  private _voice(cue: Cue, at: number, send: number): Voice {
    const env = new GainNode(this.context, { gain: 0 });
    const toRoom = new GainNode(this.context, { gain: send });
    const fader = new GainNode(this.context, { gain: 1 });
    env.connect(fader).connect(this._out);
    fader.connect(toRoom).connect(this._send);
    return { cue, at: at + 0.01, env, fader, sources: [] };
  }

  private _launch(v: Voice): void {
    this._live.add(v);
    let left = v.sources.length;
    for (const s of v.sources) {
      s.onended = () => {
        s.disconnect();
        if (--left === 0) {
          v.env.disconnect();
          v.fader.disconnect();
          this._live.delete(v);
        }
      };
    }
  }

  private _osc(v: Voice, type: OscillatorType, hz: number, start: number, stop: number, into: AudioNode = v.env): OscillatorNode {
    const o = new OscillatorNode(this.context, { type, frequency: hz });
    o.connect(into);
    o.start(start);
    o.stop(stop);
    v.sources.push(o);
    return o;
  }

  private _noiseSource(v: Voice, start: number, stop: number, into: AudioNode): AudioBufferSourceNode {
    const s = new AudioBufferSourceNode(this.context, { buffer: this._noise, loop: true });
    s.connect(into);
    s.start(start);
    s.stop(stop);
    v.sources.push(s);
    return s;
  }

  /** A recording, as it is. */
  private _sample(v: Voice, buffer: AudioBuffer, strength: number): void {
    v.env.gain.setValueAtTime(strength, v.at);
    const s = new AudioBufferSourceNode(this.context, { buffer });
    s.connect(v.env);
    s.start(v.at);
    v.sources.push(s);
  }

  /** The car landing on its tyres after a drop: a thud with the suspension's give in it, and the grit it throws up. */
  private drop(v: Voice): void {
    const t = v.at;
    const g = v.env.gain;
    g.setValueAtTime(1, t);
    // The body meets the ground, and again, softer, as it comes back down on its springs.
    for (const [at, level, hz] of [[0, 0.9, 92], [0.21, 0.3, 74]]) {
      const env = new GainNode(this.context, { gain: 0 });
      env.connect(v.env);
      env.gain.setValueAtTime(0, t + at);
      env.gain.linearRampToValueAtTime(level, t + at + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.4);
      const o = this._osc(v, "sine", hz, t + at, t + at + 0.42, env);
      o.frequency.setValueAtTime(hz, t + at);
      o.frequency.exponentialRampToValueAtTime(34, t + at + 0.3);
    }
    const grit = new BiquadFilterNode(this.context, { type: "lowpass", frequency: 1800 });
    const env = new GainNode(this.context, { gain: 0 });
    grit.connect(env).connect(v.env);
    grit.frequency.setValueAtTime(1800, t);
    grit.frequency.exponentialRampToValueAtTime(260, t + 0.5);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.4, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    this._noiseSource(v, t, t + 0.72, grit);
  }

  /** Five short blips half a second apart, then a low swell: lights out. */
  private lights(v: Voice): void {
    const t = v.at;
    const g = v.env.gain;
    g.setValueAtTime(0, t);
    for (let i = 0; i < 5; i++) {
      const at = t + i * 0.5;
      g.setValueAtTime(0, at);
      g.linearRampToValueAtTime(0.35, at + 0.005);
      g.setValueAtTime(0.35, at + 0.075);
      g.linearRampToValueAtTime(0, at + 0.08);
      this._osc(v, "sine", 880, at, at + 0.09);
    }
    const swell = t + 2.5;
    const low = new GainNode(this.context, { gain: 0 });
    low.connect(v.env);
    g.setValueAtTime(1, swell);
    low.gain.setValueAtTime(0, swell);
    low.gain.linearRampToValueAtTime(0.6, swell + 0.6);
    low.gain.linearRampToValueAtTime(0, swell + 1.2);
    this._osc(v, "sine", 55, swell, swell + 1.25, low);
  }

  /** One column of the finish's lamps. */
  private light(v: Voice): void {
    const t = v.at;
    const g = v.env.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(0.35, t + 0.005);
    g.setValueAtTime(0.35, t + 0.09);
    g.linearRampToValueAtTime(0, t + 0.12);
    this._osc(v, "sine", 880, t, t + 0.13);
  }

  /** Lights out at the finish: an engine pulls away through its first gears, across the room and gone. */
  private launch(v: Voice): void {
    const t = v.at;
    const pan = new StereoPannerNode(this.context, { pan: 0.1 });
    pan.connect(v.env);
    pan.pan.setValueAtTime(0.1, t);
    pan.pan.linearRampToValueAtTime(0.9, t + 1.1);
    const body = new BiquadFilterNode(this.context, { type: "lowpass", frequency: 700, Q: 2 });
    body.connect(pan);
    body.frequency.setValueAtTime(700, t);
    body.frequency.exponentialRampToValueAtTime(2600, t + 0.9);
    body.frequency.exponentialRampToValueAtTime(260, t + 2.1);
    for (const [k, detune] of [[1, 0], [0.5, 7], [1.5, -6]]) {
      const o = this._osc(v, "sawtooth", 95 * k, t, t + 2.2, body);
      o.detune.value = detune;
      // Each gear climbs, and the next starts lower than it ended.
      for (const [at, from, to] of [[0, 95, 250], [0.55, 175, 330], [1.15, 235, 380]]) {
        o.frequency.setValueAtTime(from * k, t + at);
        o.frequency.linearRampToValueAtTime(to * k, t + at + (at === 0 ? 0.53 : at < 1 ? 0.58 : 1));
      }
    }
    const g = v.env.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(0.24, t + 0.05);
    g.setValueAtTime(0.24, t + 0.8);
    g.exponentialRampToValueAtTime(0.0001, t + 2.15);
  }

  /** A whoosh across the stereo field as the lap crosses a sector line, as strong as the crossing is fast. */
  private sector(v: Voice, strength: number): void {
    const t = v.at;
    const pan = new StereoPannerNode(this.context, { pan: -0.6 });
    pan.connect(v.env);
    pan.pan.setValueAtTime(-0.6, t);
    pan.pan.linearRampToValueAtTime(0.6, t + 0.5);
    const band = new BiquadFilterNode(this.context, { type: "bandpass", frequency: 2500, Q: 1.2 });
    band.connect(pan);
    band.frequency.setValueAtTime(2500, t);
    band.frequency.exponentialRampToValueAtTime(400, t + 0.5);
    this._noiseSource(v, t, t + 0.6, band);
    const drop = this._osc(v, "sine", 180, t, t + 0.6, pan);
    drop.frequency.setValueAtTime(180, t);
    drop.frequency.exponentialRampToValueAtTime(90, t + 0.5);
    const g = v.env.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(0.6 * strength, t + 0.03);
    g.exponentialRampToValueAtTime(0.0001, t + 0.55);
  }

  /** Two bright notes as the scam detector's verdict lands on its screen. */
  private verdict(v: Voice): void {
    const t = v.at;
    const g = v.env.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(0.5, t + 0.01);
    g.exponentialRampToValueAtTime(0.0001, t + 0.6);
    this._osc(v, "triangle", 660, t, t + 0.62);
    this._osc(v, "triangle", 990, t, t + 0.62);
  }

  /** A shutter rattling up as a project's screen comes round. */
  private garage(v: Voice): void {
    const t = v.at;
    const am = new GainNode(this.context, { gain: 0.5 });
    am.connect(v.env);
    const depth = new GainNode(this.context, { gain: 0.5 });
    depth.connect(am.gain);
    this._osc(v, "sine", 22, t, t + 0.72, depth);
    const band = new BiquadFilterNode(this.context, { type: "bandpass", frequency: 900, Q: 2 });
    band.connect(am);
    this._noiseSource(v, t, t + 0.72, band);
    const g = v.env.gain;
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(0.35, t + 0.05);
    g.setValueAtTime(0.35, t + 0.45);
    g.linearRampToValueAtTime(0, t + 0.7);
  }

  /** A rising major arpeggio at the finish line, left to ring in the room. */
  private finish(v: Voice): void {
    const t = v.at;
    v.env.gain.setValueAtTime(1, t);
    [69, 73, 76].forEach((n, i) => {
      const at = t + i * 0.12;
      const note = new GainNode(this.context, { gain: 0 });
      note.connect(v.env);
      note.gain.setValueAtTime(0, at);
      note.gain.linearRampToValueAtTime(0.4, at + 0.01);
      note.gain.exponentialRampToValueAtTime(0.0001, at + 1.2);
      this._osc(v, "triangle", midiHz(n), at, at + 1.22, note);
    });
  }
}

/** The interface's sounds: a tick for a button or link, a rising chirp as a sheet opens, a falling one as
    it closes. Very quiet. */
export class Ui extends AudioProcessor {
  private readonly _out: GainNode;
  private readonly _noise: AudioBuffer;

  constructor(ctx: BaseAudioContext) {
    const out = new GainNode(ctx, { gain: 0.03 });
    super(ctx, () => ({}));
    this._out = out;
    this._noise = noise(ctx);
  }

  get output(): AudioNode {
    return this._out;
  }

  click(): void {
    const t = this.context.currentTime + 0.005;
    const hp = new BiquadFilterNode(this.context, { type: "highpass", frequency: 3000 });
    const s = new AudioBufferSourceNode(this.context, { buffer: this._noise });
    s.connect(hp).connect(this._out);
    s.onended = () => hp.disconnect();
    s.start(t, Math.random() * 0.9, 0.003);
  }

  open(): void {
    this._chirp(520, 780);
  }

  close(): void {
    this._chirp(780, 520);
  }

  private _chirp(from: number, to: number): void {
    const t = this.context.currentTime + 0.005;
    const env = new GainNode(this.context, { gain: 0 });
    const o = new OscillatorNode(this.context, { type: "sine", frequency: from });
    o.connect(env).connect(this._out);
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + 0.08);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.onended = () => env.disconnect();
    o.start(t);
    o.stop(t + 0.11);
  }
}
