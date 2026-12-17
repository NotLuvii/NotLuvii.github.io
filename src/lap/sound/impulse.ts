import { rng } from "../world/random";

/** A room's impulse response, generated rather than recorded (no file to license or download): seeded
    noise under a cubic decay, a different seed per ear for width, peak-normalised to 0.5 so it never
    clips. Left and right channels, `seconds` long at `sampleRate`. */
export function impulse(sampleRate: number, seconds: number, seed: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const n = Math.round(sampleRate * seconds);
  const channel = (s: number) => {
    const next = rng(s);
    const out = new Float32Array(n);
    let peak = 0;
    for (let i = 0; i < n; i++) {
      out[i] = (next() * 2 - 1) * (1 - i / n) ** 3;
      peak = Math.max(peak, Math.abs(out[i]));
    }
    const k = peak > 0 ? 0.5 / peak : 0;
    for (let i = 0; i < n; i++) out[i] *= k;
    return out;
  };
  return [channel(seed), channel(seed * 2 + 1)];
}
