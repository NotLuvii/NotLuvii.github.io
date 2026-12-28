/**
 * `npm run sounds:site [to]`: the site's own sounds, as MP3s.
 *
 * The site plays nothing but files. These are the ones that are its own: the music and the lap's moments, written
 * as sums of tones and seeded noise, rendered here once with the room they ring in, and kept in
 * src/lap/sound/files/site-*.mp3. Nothing in them comes from a recording, so there is no licence to clear. A
 * recording put in by `npm run sounds` plays in place of the site's own where there is one.
 *
 * Prints how loud each was before it was levelled: src/lap/sound/files.ts plays them back at that (LEVELS).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { level, mp3 } from "./sounds.mjs";

const RATE = 44100;
/** How long each is before its room has rung out, seconds, and how much of it is sent there. */
const SHOTS = {
  "site-sector": [0.62, 0.2],
  "site-verdict": [0.64, 0.2],
  "site-screen": [0.74, 0.2],
  "site-finish": [1.5, 0.5],
  "site-light": [0.15, 0.2],
  "site-launch": [2.25, 0.2],
  "site-landing": [0.75, 0.2],
  "site-click": [0.01, 0],
  "site-open": [0.12, 0],
  "site-close": [0.12, 0],
};
/** The loudest a file goes. */
const PEAK = 0.85;

/** Runs in a browser: draws `name` as two channels of samples, in base64. */
async function draw({ name, seconds, send, rate }) {
  const random = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
  // The paddock's is a far larger place.
  const ROOM = name === "site-music-paddock" ? 7 : 2.4;
  const ctx = new OfflineAudioContext(2, Math.ceil((seconds + (send ? ROOM : 0)) * rate), rate);
  const gain = (g, into) => {
    const n = new GainNode(ctx, { gain: g });
    if (into) n.connect(into);
    return n;
  };
  const filter = (o, into) => {
    const n = new BiquadFilterNode(ctx, o);
    n.connect(into);
    return n;
  };
  const osc = (type, f, from, to, into, detune = 0) => {
    const o = new OscillatorNode(ctx, { type, frequency: f, detune });
    o.connect(into);
    o.start(from);
    o.stop(to);
    return o;
  };
  const hiss = new AudioBuffer({ numberOfChannels: 1, length: rate, sampleRate: rate });
  const next = random(23);
  hiss.getChannelData(0).forEach((_, i, a) => (a[i] = next() * 2 - 1));
  const noise = (from, to, into) => {
    const s = new AudioBufferSourceNode(ctx, { buffer: hiss, loop: true });
    s.connect(into);
    s.start(from);
    s.stop(to);
  };
  const across = (from, to, end, into) => {
    const p = new StereoPannerNode(ctx, { pan: from });
    p.pan.setValueAtTime(from, 0);
    p.pan.linearRampToValueAtTime(to, end);
    p.connect(into);
    return p;
  };

  const out = gain(1, ctx.destination);
  if (send) {
    // The room: noise that dies away, a different one in each ear, passing a sound on at about its own loudness.
    const n = Math.round(rate * ROOM);
    const room = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: rate });
    for (const c of [0, 1]) {
      const r = random(c ? 3 : 1);
      const x = Float32Array.from({ length: n }, (_, i) => (r() * 2 - 1) * (1 - i / n) ** 3);
      const k = 1 / Math.sqrt(x.reduce((a, v) => a + v * v, 0));
      room.copyToChannel(x.map((v) => v * k), c);
    }
    const conv = new ConvolverNode(ctx, { disableNormalization: true, buffer: room });
    out.connect(gain(send * (name.startsWith("site-music") ? 0.5 : 0.5 / 0.32))).connect(conv).connect(ctx.destination);
  }
  const env = gain(0, out);
  const g = env.gain;

  const chirp = (from, to) => {
    const o = osc("sine", from, 0, 0.11, env);
    o.frequency.setValueAtTime(from, 0);
    o.frequency.exponentialRampToValueAtTime(to, 0.08);
    g.setValueAtTime(0, 0);
    g.linearRampToValueAtTime(1, 0.005);
    g.exponentialRampToValueAtTime(0.0001, 0.1);
  };

  const sounds = {
    /** A slow pad and a soft pulse, four bars in each of seven chords, from A minor round to A major; it comes and goes
        at its ends, so that it can go round. */
    "site-music": () => {
      const BEAT = 60 / 92;
      const PART = 16 * BEAT;
      const parts = [
        [[45, 52, 60, 64], 0.3],
        [[41, 48, 57, 64], 0.6],
        [[38, 45, 53, 60], 0.6],
        [[36, 43, 52, 59], 0.7],
        [[43, 50, 59, 66], 0.4],
        [[40, 47, 55, 62], 0.3],
        [[45, 52, 61, 64], 0.8],
      ];
      g.setValueAtTime(0, 0);
      g.linearRampToValueAtTime(1, 2 * BEAT);
      g.setValueAtTime(1, seconds - 6 * BEAT);
      g.linearRampToValueAtTime(0, seconds - 0.05);
      const pad = gain(0.18, env);
      osc("sine", 0.07, 0, seconds, gain(0.04, pad.gain));
      const sum = gain(1 / 8, pad);
      for (const v of [0, 1, 2, 3])
        for (const detune of [-7, 7]) {
          const f = osc("sawtooth", hz(parts[0][0][v]), 0, seconds, sum, detune).frequency;
          parts.forEach(([chord], i) => i && f.setTargetAtTime(hz(chord[v]), i * PART, 0.6));
        }
      const pulse = gain(0.35 * parts[0][1], env);
      parts.forEach(([, level], i) => i && pulse.gain.setTargetAtTime(0.35 * level, i * PART, 0.5));
      for (let t = 0; t < seconds - 0.3; t += BEAT) {
        const e = gain(0, pulse);
        e.gain.setValueAtTime(0, t);
        e.gain.linearRampToValueAtTime(1, t + 0.005);
        e.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        const o = osc("sine", 60, t, t + 0.3, e);
        o.frequency.setValueAtTime(60, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      }
    },
    /** The paddock's: weightless. No beat; eight wide chords that swell into one another, a thin shimmer over them, a
        breath of air, and now and then a glass note left to ring in a very large room. */
    "site-music-paddock": () => {
      const PART = seconds / 8;
      const chords = [
        [40, 59, 62, 66, 67, 74],
        [36, 55, 64, 66, 71, 74],
        [43, 59, 62, 69, 71, 74],
        [38, 57, 64, 66, 69, 76],
        [45, 60, 64, 67, 71, 76],
        [36, 59, 64, 67, 74, 78],
        [47, 57, 62, 66, 69, 76],
        [36, 55, 64, 67, 71, 74],
      ];
      g.setValueAtTime(0, 0);
      g.linearRampToValueAtTime(1, 3);
      g.setValueAtTime(1, seconds - 5);
      g.linearRampToValueAtTime(0, seconds - 0.05);
      const chance = random(7);
      const soft = filter({ type: "lowpass", frequency: 2600, Q: 0.3 }, env);
      osc("sine", 0.031, 0, seconds, gain(1100, soft.frequency));
      const swell = (at, level, into) => {
        const e = gain(0, into);
        e.gain.setValueAtTime(0, Math.max(0, at - 2.5));
        e.gain.setTargetAtTime(level, Math.max(0, at - 2.5), 1.6);
        e.gain.setTargetAtTime(0, at + PART - 1.5, 1.7);
        return e;
      };
      chords.forEach((chord, i) => {
        const at = i * PART;
        const from = Math.max(0, at - 2.5);
        const to = Math.min(seconds, at + PART + 7);
        chord.forEach((n, v) => {
          const low = v === 0;
          const side = new StereoPannerNode(ctx, { pan: low ? 0 : ((v % 2 ? -1 : 1) * (0.25 + 0.12 * v)) });
          side.connect(swell(at + (low ? 0 : v * 0.35), low ? 0.08 : 0.075, soft));
          for (const detune of low ? [0] : [-6, 1, 7]) osc(low ? "sine" : "triangle", hz(n), from, to, side, detune + chance() * 2);
          // The same note two octaves up, barely there, coming and going.
          if (v > 2) {
            const drift = gain(0.5, swell(at + 1 + v * 0.4, 0.04, env));
            osc("sine", 0.11 + 0.05 * chance(), from, to, gain(0.5, drift.gain));
            const far = new StereoPannerNode(ctx, { pan: chance() * 1.6 - 0.8 });
            far.connect(drift);
            for (const detune of [-5, 5]) osc("sine", hz(n + 24), from, to, far, detune);
          }
        });
        // Two or three glass notes to a chord, from its upper half.
        const notes = i % 2 ? 2 : 3;
        for (let k = 0; k < notes; k++) {
          const when = at + 1.2 + (k + 0.6 * chance()) * ((PART - 1.5) / notes);
          if (when > seconds - 7) continue;
          const f = hz(chord[3 + Math.floor(chance() * 3)] + 12);
          const place = new StereoPannerNode(ctx, { pan: chance() * 1.4 - 0.7 });
          place.connect(env);
          for (const [ratio, loud, rings] of [[1, 0.1, 1.5], [2.002, 0.032, 0.9], [3.01, 0.014, 0.45]]) {
            const e = gain(0, place);
            e.gain.setValueAtTime(0, when);
            e.gain.linearRampToValueAtTime(loud, when + 0.03);
            e.gain.setTargetAtTime(0, when + 0.03, rings);
            osc("sine", f * ratio, when, when + 6.5, e);
          }
        }
      });
      // Air: noise, breathing slowly.
      const air = gain(0.014, env);
      osc("sine", 0.05, 0, seconds, gain(0.011, air.gain));
      const band = filter({ type: "bandpass", frequency: 1800, Q: 0.8 }, air);
      osc("sine", 0.023, 0, seconds, gain(700, band.frequency));
      noise(0, seconds, band);
    },
    /** A whoosh from one side to the other, for a sector line. */
    "site-sector": () => {
      const pan = across(-0.6, 0.6, 0.5, env);
      const band = filter({ type: "bandpass", frequency: 2500, Q: 1.2 }, pan);
      band.frequency.setValueAtTime(2500, 0);
      band.frequency.exponentialRampToValueAtTime(400, 0.5);
      noise(0, 0.6, band);
      const o = osc("sine", 180, 0, 0.6, pan);
      o.frequency.setValueAtTime(180, 0);
      o.frequency.exponentialRampToValueAtTime(90, 0.5);
      g.setValueAtTime(0, 0);
      g.linearRampToValueAtTime(0.6, 0.03);
      g.exponentialRampToValueAtTime(0.0001, 0.55);
    },
    /** Two bright notes, as the scam detector's verdict lands. */
    "site-verdict": () => {
      g.setValueAtTime(0, 0);
      g.linearRampToValueAtTime(0.5, 0.01);
      g.exponentialRampToValueAtTime(0.0001, 0.6);
      osc("triangle", 660, 0, 0.62, env);
      osc("triangle", 990, 0, 0.62, env);
    },
    /** A shutter rattling up, as a project's screen comes round. */
    "site-screen": () => {
      const am = gain(0.5, env);
      osc("sine", 22, 0, 0.72, gain(0.5, am.gain));
      noise(0, 0.72, filter({ type: "bandpass", frequency: 900, Q: 2 }, am));
      g.setValueAtTime(0, 0);
      g.linearRampToValueAtTime(0.35, 0.05);
      g.setValueAtTime(0.35, 0.45);
      g.linearRampToValueAtTime(0, 0.7);
    },
    /** A rising major arpeggio at the finish line. */
    "site-finish": () => {
      g.setValueAtTime(1, 0);
      [69, 73, 76].forEach((n, i) => {
        const at = i * 0.12;
        const note = gain(0, env);
        note.gain.setValueAtTime(0, at);
        note.gain.linearRampToValueAtTime(0.4, at + 0.01);
        note.gain.exponentialRampToValueAtTime(0.0001, at + 1.2);
        osc("triangle", hz(n), at, at + 1.22, note);
      });
    },
    /** One of the finish's lamps. */
    "site-light": () => {
      g.setValueAtTime(0, 0);
      g.linearRampToValueAtTime(0.35, 0.005);
      g.setValueAtTime(0.35, 0.09);
      g.linearRampToValueAtTime(0, 0.12);
      osc("sine", 880, 0, 0.13, env);
    },
    /** Lights out: an engine pulls away through its first gears, across the room and gone. */
    "site-launch": () => {
      const body = filter({ type: "lowpass", frequency: 700, Q: 2 }, across(0.1, 0.9, 1.1, env));
      body.frequency.setValueAtTime(700, 0);
      body.frequency.exponentialRampToValueAtTime(1000, 0.9);
      body.frequency.exponentialRampToValueAtTime(260, 2.1);
      for (const [k, detune] of [[1, 0], [0.5, 7], [1.5, -6]]) {
        const o = osc("sawtooth", 95 * k, 0, 2.2, body, detune);
        // Each gear climbs, and the next starts lower than it ended.
        for (const [at, from, to] of [[0, 95, 250], [0.55, 175, 330], [1.15, 235, 380]]) {
          o.frequency.setValueAtTime(from * k, at);
          o.frequency.linearRampToValueAtTime(to * k, at + (at === 0 ? 0.53 : at < 1 ? 0.58 : 1));
        }
      }
      g.setValueAtTime(0, 0);
      g.linearRampToValueAtTime(0.24, 0.05);
      g.setValueAtTime(0.24, 0.8);
      g.exponentialRampToValueAtTime(0.0001, 2.15);
    },
    /** The car landing on its tyres: a thud, a softer one as it comes back down on its springs, and the grit. */
    "site-landing": () => {
      g.setValueAtTime(1, 0);
      for (const [at, loud, f] of [[0, 0.9, 92], [0.21, 0.3, 74]]) {
        const e = gain(0, env);
        e.gain.setValueAtTime(0, at);
        e.gain.linearRampToValueAtTime(loud, at + 0.006);
        e.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
        const o = osc("sine", f, at, at + 0.42, e);
        o.frequency.setValueAtTime(f, at);
        o.frequency.exponentialRampToValueAtTime(34, at + 0.3);
      }
      const e = gain(0, env);
      const grit = filter({ type: "lowpass", frequency: 1800 }, e);
      grit.frequency.setValueAtTime(1800, 0);
      grit.frequency.exponentialRampToValueAtTime(260, 0.5);
      e.gain.setValueAtTime(0, 0);
      e.gain.linearRampToValueAtTime(0.4, 0.01);
      e.gain.exponentialRampToValueAtTime(0.0001, 0.7);
      noise(0, 0.72, grit);
    },
    /** The interface: a tick, a chirp up as a sheet opens and down as it closes. */
    "site-click": () => {
      g.setValueAtTime(1, 0);
      noise(0, 0.003, filter({ type: "highpass", frequency: 3000 }, env));
    },
    "site-open": () => chirp(520, 780),
    "site-close": () => chirp(780, 520),
  };
  sounds[name]();
  const b = await ctx.startRendering();
  return [0, 1].map((c) => {
    const raw = new Uint8Array(b.getChannelData(c).buffer);
    let text = "";
    for (let i = 0; i < raw.length; i += 32768) text += String.fromCharCode(...raw.subarray(i, i + 32768));
    return btoa(text);
  });
}

const peakOf = (channels) => channels.reduce((a, c) => c.reduce((m, x) => Math.max(m, Math.abs(x)), a), 0);

/** Without the end that can't be heard (60 dB under its loudest), and that end let down softly. */
export function trimmed(channels) {
  const floor = peakOf(channels) / 1000;
  let end = channels[0].length;
  while (end > 1 && channels.every((c) => Math.abs(c[end - 1]) < floor)) end--;
  const soft = Math.min(Math.round(0.02 * RATE), Math.floor(end / 4));
  return channels.map((c) => c.slice(0, end).map((x, i) => x * Math.min(1, (end - i) / soft)));
}

async function main() {
  const to = resolve(process.argv[2] ?? "src/lap/sound/files");
  mkdirSync(to, { recursive: true });
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  try {
    const page = await browser.newPage();
    const make = async (name, seconds, send) =>
      (await page.evaluate(draw, { name, seconds, send, rate: RATE })).map((p) => {
        const raw = Buffer.from(p, "base64");
        return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
      });
    const write = (name, channels, kbps, said) => {
      const file = mp3(channels, kbps);
      writeFileSync(join(to, `${name}.mp3`), file);
      console.log(`${name}.mp3`.padEnd(20), `${(channels[0].length / RATE).toFixed(2)} s`.padEnd(8), `${(file.length / 1024).toFixed(0)} KB`.padEnd(7), said);
    };
    const seconds = (28 * 4 * 60) / 92;
    const song = (await make("site-music", seconds, 0.35)).map((c) => c.subarray(0, Math.round(seconds * RATE)));
    // Quieter than a recorded song (tools/sounds.mjs): its few low notes carry through the filter whole.
    write("site-music", level(song, { rms: 0.065 }), 96, "");
    const PADDOCK = 76;
    const high = (await make("site-music-paddock", PADDOCK, 1.5)).map((c) => c.subarray(0, PADDOCK * RATE));
    // Its room rings on past its end: that is let down with it.
    write("site-music-paddock", level(high.map((c) => c.map((x, i) => x * Math.min(1, (c.length - i) / (3 * RATE)))), { rms: 0.065 }), 96, "");
    for (const [name, [s, send]] of Object.entries(SHOTS)) {
      const drawn = trimmed(await make(name, s, send));
      const channels = send ? drawn : [drawn[0]];
      write(name, level(channels, { peak: PEAK }), send ? 128 : 96, `played at ${((peakOf(channels) / PEAK) * (send ? 0.32 : 0.03)).toFixed(3)}`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
