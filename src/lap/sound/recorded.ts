import { AudioProcessor, BufferPlayer, type SchedulableParam } from "@audiorective/core";
import { among, engineAt, engineCutoff, seamless } from "./engine-mix";

/* What plays from Luvneet's recordings for as long as sound is on: the song, streamed and muffled; the V10's
   loops, which follow the speed; the garage behind the pit lane and the paddock. */

/** Moves a param towards `to` from wherever it is, in about three times `seconds`. */
function glide(p: SchedulableParam, now: number, to: number, seconds: number): void {
  p.cancelScheduledValues(now);
  p.setValueAtTime(p.read(), now);
  p.setTargetAtTime(to, now, seconds);
}

/** The song, looped, through two low-pass filters one after the other (24 dB an octave: as through a wall). It
    streams, so a long one costs no memory and starts before it has all arrived. */
export class Song extends AudioProcessor<{ cutoff: SchedulableParam; share: SchedulableParam }> {
  /** How long the master takes to fade out, and a little: only then is the song paused. */
  private static readonly PAUSE_MS = 280;
  /** How slowly one song gives way to the other, and how long until nothing of it is left. */
  private static readonly CROSS = 0.3;
  private static readonly CROSSED_MS = 1800;
  private readonly _tape: HTMLAudioElement;
  private readonly _out: GainNode;
  private readonly _send: GainNode;
  private _target: number;
  private _pausing: ReturnType<typeof setTimeout> | undefined;
  private _on = false;
  private _there: boolean;

  /** `there`: whether it is the one to be heard, to begin with. */
  constructor(ctx: AudioContext, tape: HTMLAudioElement, cutoff: number, there = true) {
    const first = new BiquadFilterNode(ctx, { type: "lowpass", Q: 0.5, frequency: cutoff });
    const second = new BiquadFilterNode(ctx, { type: "lowpass", Q: 0.9, frequency: cutoff });
    const out = new GainNode(ctx, { gain: 0.6 });
    const send = new GainNode(ctx, { gain: 0.12 });
    const share = new GainNode(ctx, { gain: there ? 1 : 0 });
    const player = new MediaElementAudioSourceNode(ctx, { mediaElement: tape });
    super(ctx, ({ param }) => ({ params: { cutoff: param({ default: cutoff, bind: first.frequency }), share: param({ default: there ? 1 : 0, bind: share.gain }) } }));
    this._there = there;
    this._tape = tape;
    this._out = out;
    this._send = send;
    this._second = second;
    this._target = cutoff;
    this.defineGraph(() => [
      [player, first],
      [first, second],
      [second, share],
      [share, out],
      [share, send],
    ]);
  }
  private readonly _second: BiquadFilterNode;

  get output(): AudioNode {
    return this._out;
  }
  /** What the song sends to the room. */
  get send(): AudioNode {
    return this._send;
  }

  /** Moves the filters towards `hz`; changes under 1% are let be. */
  setCutoff(hz: number): void {
    if (Math.abs(hz - this._target) < 0.01 * this._target) return;
    this._target = hz;
    const now = this.context.currentTime;
    glide(this.params.cutoff, now, hz, 0.15);
    const f = this._second.frequency;
    f.cancelScheduledValues(now);
    f.setValueAtTime(f.value, now);
    f.setTargetAtTime(hz, now, 0.15);
  }

  /** Plays on from where it was. False when the browser wouldn't let it (iOS wants the gesture itself): try again
      in the next one. */
  start(): Promise<boolean> {
    this._on = true;
    return this._run();
  }
  stop(): void {
    this._on = false;
    void this._run();
  }
  /** Comes in, or gives way to the other song; it keeps its place meanwhile. False as for `start`. */
  hear(there: boolean): Promise<boolean> {
    if (there === this._there) return Promise.resolve(true);
    this._there = there;
    glide(this.params.share, this.context.currentTime, there ? 1 : 0, Song.CROSS);
    return this._run();
  }

  /** Runs while it is wanted; stops once it can't be heard. */
  private async _run(): Promise<boolean> {
    clearTimeout(this._pausing);
    if (this._on && this._there)
      return this._tape.play().then(
        () => true,
        () => false,
      );
    this._pausing = setTimeout(() => this._tape.pause(), this._on ? Song.CROSSED_MS : Song.PAUSE_MS);
    return true;
  }

  override destroy(): void {
    clearTimeout(this._pausing);
    this._tape.pause();
    super.destroy();
  }
}

/** A recording made into a loop, a quarter of a second of its end folded over its start. */
function looped(ctx: BaseAudioContext, b: AudioBuffer): AudioBuffer {
  const parts = Array.from({ length: b.numberOfChannels }, (_, c) => seamless(b.getChannelData(c), 0.25 * b.sampleRate));
  const out = ctx.createBuffer(parts.length, parts[0].length, b.sampleRate);
  parts.forEach((p, c) => out.getChannelData(c).set(p));
  return out;
}

const LOOPS = ["idle", "low", "high"] as const;
type Loop = (typeof LOOPS)[number];

/** The V10: up to three loops, one held at each end of the revs and one between, crossed as the speed changes, all through two
    low-pass filters one after the other, as the song is. */
export class V10 extends AudioProcessor {
  private readonly _in: GainNode;
  private readonly _walls: BiquadFilterNode[];
  private readonly _out: GainNode;
  private readonly _players: Partial<Record<Loop, BufferPlayer>> = {};
  private _revs = 0;
  private _there = true;

  constructor(ctx: BaseAudioContext) {
    const into = new GainNode(ctx, { gain: 1 });
    const walls = [0.5, 0.9].map((Q) => new BiquadFilterNode(ctx, { type: "lowpass", Q, frequency: engineCutoff(0) }));
    const out = new GainNode(ctx, { gain: 1 });
    super(ctx, () => ({}));
    this._in = into;
    this._walls = walls;
    this._out = out;
    this.defineGraph(() => [
      [into, walls[0]],
      [walls[0], walls[1]],
      [walls[1], out],
    ]);
  }
  get output(): AudioNode {
    return this._out;
  }

  /** Takes one of its loops, once it has loaded; it plays, unheard until the mix asks for it. */
  load(loop: Loop, buffer: AudioBuffer): void {
    const p = new BufferPlayer(this.context, { buffer: looped(this.context, buffer), loop: true, volume: 0 });
    p.output.connect(this._in);
    p.start();
    this._players[loop] = p;
    this._mix();
  }

  /** The revs, 0–1, and whether the car is there at all (at the finish it leaves). */
  set(revs: number, there: boolean): void {
    if (there === this._there && Math.abs(revs - this._revs) < 0.01) return;
    this._revs = revs;
    this._there = there;
    this._mix();
  }

  private _mix(): void {
    const has = { idle: !!this._players.idle, low: !!this._players.low, high: !!this._players.high };
    const m = among(engineAt(this._revs), has);
    const now = this.context.currentTime;
    for (const { frequency: f } of this._walls) {
      f.cancelScheduledValues(now);
      f.setValueAtTime(f.value, now);
      f.setTargetAtTime(engineCutoff(this._revs), now, 0.12);
    }
    for (const loop of LOOPS) {
      const p = this._players[loop];
      if (!p) continue;
      glide(p.params.volume, now, this._there ? m[loop] : 0, 0.12);
      glide(p.params.rate, now, m.rate, 0.12);
    }
  }

  override destroy(): void {
    for (const p of Object.values(this._players)) p.destroy();
    super.destroy();
  }
}

/** The garage: a quiet loop that comes and goes with the chapter. */
export class Ambience extends AudioProcessor {
  /** How loud it is when it is heard whole. */
  private static readonly LEVEL = 0.16;
  private readonly _out: GainNode;
  private _player: BufferPlayer | null = null;
  private _amount = 0;

  constructor(ctx: BaseAudioContext) {
    const out = new GainNode(ctx, { gain: 1 });
    super(ctx, () => ({}));
    this._out = out;
  }
  get output(): AudioNode {
    return this._out;
  }
  load(buffer: AudioBuffer): void {
    this._player = new BufferPlayer(this.context, { buffer: looped(this.context, buffer), loop: true, volume: Ambience.LEVEL * this._amount });
    this._player.output.connect(this._out);
    this._player.start();
  }
  set(amount: number): void {
    if (Math.abs(amount - this._amount) < 0.01 && (amount > 0) === (this._amount > 0)) return;
    this._amount = amount;
    if (this._player) glide(this._player.params.volume, this.context.currentTime, Ambience.LEVEL * amount, 0.2);
  }
  override destroy(): void {
    this._player?.destroy();
    super.destroy();
  }
}
