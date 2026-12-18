import { rng } from "../world/random";

/** A room's impulse response, generated rather than recorded (no file to license or download): seeded
    noise under a cubic decay, a different seed per ear for width. Each ear is scaled to unit energy, so
    the room passes a sound at about its own loudness whatever its length (a peak-normalised impulse of
    noise is some 30 dB louder, and longer rooms louder still). Left and right channels, `seconds` long
    at `sampleRate`. */
export function impulse(sampleRate: number, seconds: number, seed: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const n = Math.round(sampleRate * seconds);
  const channel = (s: number) => {
    const next = rng(s);
    const out = new Float32Array(n);
    let energy = 0;
    for (let i = 0; i < n; i++) {
      out[i] = (next() * 2 - 1) * (1 - i / n) ** 3;
      energy += out[i] * out[i];
    }
    const k = energy > 0 ? 1 / Math.sqrt(energy) : 0;
    for (let i = 0; i < n; i++) out[i] *= k;
    return out;
  };
  return [channel(seed), channel(seed * 2 + 1)];
}
