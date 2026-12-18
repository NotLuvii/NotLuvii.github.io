import { AudioProcessor, type Param, type SchedulableParam } from "@audiorective/core";
import { Clock, LinearBarRuler, Timeline } from "@audiorective/clock";
import { rng } from "../world/random";
import { midiHz, type Mood } from "./mix";

/* The music (spec 5.7): a slow pad and a soft pulse, synthesized here, through one low-pass filter that
   each chapter sets and the scroll speed opens. */

/** How far apart each pad voice's two oscillators are tuned, cents. */
const DETUNE = 7;
/** The pulse's tempo. */
export const BPM = 92;

/** Four voices, each two detuned sawtooths, gliding from chord to chord; a slow swell keeps it alive. */
export class Pad extends AudioProcessor<{ level: SchedulableParam }> {
  private readonly _out: GainNode;
  private readonly _voices: OscillatorNode[][];
  private _notes: number[];

  constructor(ctx: BaseAudioContext, chord: number[]) {
    const out = new GainNode(ctx, { gain: 0.18 });
    const voices = chord.map((n) => [-DETUNE, DETUNE].map((detune) => new OscillatorNode(ctx, { type: "sawtooth", frequency: midiHz(n), detune })));
    const sum = new GainNode(ctx, { gain: 1 / (2 * chord.length) });
    const swell = new OscillatorNode(ctx, { frequency: 0.07 });
    const depth = new GainNode(ctx, { gain: 0.04 });
    super(ctx, ({ param }) => ({ params: { level: param({ default: 0.18, bind: out.gain }) } }));
    this._out = out;
    this._voices = voices;
    this._notes = [...chord];
    this.defineGraph(() => [...voices.flat().map((o) => [o, sum] as const), [sum, out], [swell, depth], [depth, out.gain]]);
    for (const o of [...voices.flat(), swell]) o.start();
  }

  get output(): AudioNode {
    return this._out;
  }
  /** The chord sounding (MIDI notes). */
  get notes(): number[] {
    return this._notes;
  }

  /** Glides every voice to `chord`'s notes over about a second. */
  glide(chord: number[]): void {
    const now = this.context.currentTime;
    this._voices.forEach((pair, i) => {
      for (const o of pair) {
        o.frequency.cancelScheduledValues(now);
        o.frequency.setValueAtTime(o.frequency.value, now);
        o.frequency.setTargetAtTime(midiHz(chord[i]), now, 0.6);
      }
    });
    this._notes = [...chord];
  }

  override destroy(): void {
    for (const o of this._voices.flat()) o.stop();
    super.destroy();
  }
}

const bars = (ctx: BaseAudioContext) => new Timeline({ audioContext: ctx, bpm: BPM }).addRuler("bar", new LinearBarRuler({ numerator: 4, denominator: 4 }));

/** A soft kick on each beat and, as the scroll speeds up, a ticking hat on each eighth, kept in time
    by the audiorective clock. The clock (a worker ticking 40 times a second) exists only while the
    pulse plays: made at each start, ended at each stop. */
export class Pulse extends AudioProcessor<{ level: SchedulableParam; hat: Param<number> }> {
  private readonly _out: GainNode;
  private readonly _noise: AudioBuffer;
  private readonly _timeline: ReturnType<typeof bars>;
  private _clock: Clock<{ bar: LinearBarRuler }> | null = null;

  constructor(ctx: BaseAudioContext) {
    const out = new GainNode(ctx, { gain: 0.3 });
    super(ctx, ({ param }) => ({ params: { level: param({ default: 0.3, bind: out.gain }), hat: param({ default: 0 }) } }));
    this._out = out;
    const next = rng(11);
    this._noise = new AudioBuffer({ numberOfChannels: 1, length: Math.round(ctx.sampleRate * 0.25), sampleRate: ctx.sampleRate });
    this._noise.getChannelData(0).forEach((_, i, a) => (a[i] = next() * 2 - 1));
    this._timeline = bars(ctx);
  }

  get output(): AudioNode {
    return this._out;
  }
  start(): void {
    if (this._clock) return;
    this._clock = new Clock({
      timeline: this._timeline,
      onTick: (w) => {
        for (const { time, index } of w.rulers.bar.grid(8)) {
          if (index % 2 === 0) this._kick(time);
          const hat = this.params.hat.value;
          if (hat > 0.02) this._hat(time, hat);
        }
      },
    });
    this._clock.start();
  }
  stop(): void {
    this._clock?.stop();
    this._clock?.destroy();
    this._clock = null;
  }

  private _kick(when: number): void {
    const ctx = this.context;
    const osc = new OscillatorNode(ctx, { frequency: 60 });
    const env = new GainNode(ctx, { gain: 0 });
    osc.frequency.setValueAtTime(60, when);
    osc.frequency.exponentialRampToValueAtTime(40, when + 0.12);
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(1, when + 0.005);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.25);
    osc.connect(env).connect(this._out);
    osc.onended = () => env.disconnect();
    osc.start(when);
    osc.stop(when + 0.3);
  }

  private _hat(when: number, level: number): void {
    const ctx = this.context;
    const src = new AudioBufferSourceNode(ctx, { buffer: this._noise });
    const hp = new BiquadFilterNode(ctx, { type: "highpass", frequency: 7000 });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueAtTime(0.25 * level, when);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.04);
    src.connect(hp).connect(env).connect(this._out);
    src.onended = () => env.disconnect();
    src.start(when);
    src.stop(when + 0.06);
  }

  override destroy(): void {
    this.stop();
    super.destroy();
  }
}

/** The pad and the pulse through one low-pass filter: `cutoff` is its frequency. `send` feeds the room. */
export class Music extends AudioProcessor<{ cutoff: SchedulableParam }> {
  readonly pad: Pad;
  readonly pulse: Pulse;
  private readonly _out: GainNode;
  private readonly _send: GainNode;
  /** Where the filter is heading (Hz). */
  private _target: number;

  constructor(ctx: BaseAudioContext, first: Mood) {
    const filter = new BiquadFilterNode(ctx, { type: "lowpass", Q: 0.9, frequency: first.cutoff });
    const out = new GainNode(ctx);
    const send = new GainNode(ctx, { gain: 0.35 });
    const pad = new Pad(ctx, first.chord);
    const pulse = new Pulse(ctx);
    super(ctx, ({ param }) => ({ params: { cutoff: param({ default: first.cutoff, bind: filter.frequency }) } }));
    this.pad = pad;
    this.pulse = pulse;
    this._out = out;
    this._send = send;
    this._target = first.cutoff;
    this.defineGraph(() => [
      [pad, filter],
      [pulse, filter],
      [filter, out],
      [filter, send],
    ]);
  }

  get output(): AudioNode {
    return this._out;
  }
  /** What the music sends to the room. */
  get send(): AudioNode {
    return this._send;
  }

  /** Takes on a chapter's mood: its chord (gliding) and its pulse's level. */
  mood(m: Mood): void {
    if (m.chord.some((n, i) => n !== this.pad.notes[i])) this.pad.glide(m.chord);
    const level = this.pulse.params.level;
    const now = this.context.currentTime;
    level.cancelScheduledValues(now);
    level.setValueAtTime(level.read(), now);
    level.setTargetAtTime(0.35 * m.pulse, now, 0.5);
  }

  /** Moves the filter towards `hz` (a short glide); changes under 1% are let be. */
  setCutoff(hz: number): void {
    if (Math.abs(hz - this._target) < 0.01 * this._target) return;
    this._target = hz;
    const c = this.params.cutoff;
    const now = this.context.currentTime;
    c.cancelScheduledValues(now);
    c.setValueAtTime(c.read(), now);
    c.setTargetAtTime(hz, now, 0.15);
  }

  start(): void {
    this.pulse.start();
  }
  stop(): void {
    this.pulse.stop();
  }

  override destroy(): void {
    this.pad.destroy();
    this.pulse.destroy();
    super.destroy();
  }
}
