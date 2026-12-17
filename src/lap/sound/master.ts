import { AudioProcessor, type SchedulableParam } from "@audiorective/core";
import { impulse } from "./impulse";

/** The room every sound plays in: a convolution reverb whose impulse is generated (no recording to
    license), shorter on the low tier to save a phone's processor. */
export class Room extends AudioProcessor {
  private readonly _in: ConvolverNode;
  private readonly _out: GainNode;

  constructor(ctx: BaseAudioContext, seconds: number) {
    const conv = new ConvolverNode(ctx, { disableNormalization: true });
    const [l, r] = impulse(ctx.sampleRate, seconds, 1);
    const buffer = new AudioBuffer({ numberOfChannels: 2, length: l.length, sampleRate: ctx.sampleRate });
    buffer.copyToChannel(l, 0);
    buffer.copyToChannel(r, 1);
    conv.buffer = buffer;
    const out = new GainNode(ctx, { gain: 0.5 });
    super(ctx, () => ({}));
    this._in = conv;
    this._out = out;
    this.defineGraph(() => [[conv, out]]);
  }

  override get input(): AudioNode {
    return this._in;
  }
  get output(): AudioNode {
    return this._out;
  }
}

/** The master bus: a fader, a gentle compressor that keeps the moments from jumping out, and a meter
    on what leaves for the speakers. Off (0) until sound is turned on. */
export class Master extends AudioProcessor<{ volume: SchedulableParam }> {
  /** The fader's level when sound is on. */
  static readonly ON = 0.7;
  private readonly _in: GainNode;
  private readonly _meter: AnalyserNode;
  private readonly _buf: Float32Array<ArrayBuffer>;

  constructor(ctx: BaseAudioContext) {
    const fader = new GainNode(ctx, { gain: 0 });
    const comp = new DynamicsCompressorNode(ctx, { threshold: -18, knee: 6, ratio: 3, attack: 0.005, release: 0.2 });
    const meter = new AnalyserNode(ctx, { fftSize: 2048 });
    super(ctx, ({ param }) => ({ params: { volume: param({ default: 0, bind: fader.gain }) } }));
    this._in = fader;
    this._meter = meter;
    this._buf = new Float32Array(meter.fftSize);
    this.defineGraph(() => [
      [fader, comp],
      [comp, meter],
    ]);
  }

  override get input(): AudioNode {
    return this._in;
  }
  get output(): AudioNode {
    return this._meter;
  }

  /** Fades the fader to on or off over `seconds` (a straight ramp from where it is now). */
  fade(on: boolean, seconds = 0.25): void {
    const v = this.params.volume;
    const now = this.context.currentTime;
    v.cancelScheduledValues(now);
    v.setValueAtTime(v.read(), now);
    v.linearRampToValueAtTime(on ? Master.ON : 0, now + seconds);
  }

  /** The RMS and the peak of the last ~43 ms leaving for the speakers. */
  meter(): { level: number; peak: number } {
    this._meter.getFloatTimeDomainData(this._buf);
    let sum = 0;
    let peak = 0;
    for (const x of this._buf) {
      sum += x * x;
      peak = Math.max(peak, Math.abs(x));
    }
    return { level: Math.sqrt(sum / this._buf.length), peak };
  }
}
