/**
 * `npm run sounds [from] [to]`: the site's copies of Luvneet's recordings.
 *
 * Reads the originals (WAV, FLAC, MP3 or OGG) from Documents/Portfolio sounds, under the names in SPECS
 * and nothing else, and writes src/lap/sound/files/<name>.mp3; what is no longer there is removed. The build
 * picks up whichever files exist. Each needs a line in the folder's licences.txt that begins with its name:
 * one without is left out, as everything on the site is public. The originals are only ever read, and are
 * decoded in a browser's sandbox, as they come from elsewhere.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, parse, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Mp3Encoder } from "@breezystack/lamejs";

const LOOP = { channels: 1, kbps: 96, rms: 0.14 };
const SHOT = { channels: 1, kbps: 96, peak: 0.85, trim: true };
/** How each is made: how loud (its average for what plays on, its peak for what hits), and whether the silence
    before it goes. The song is small because it is only ever heard muffled. */
export const SPECS = {
  music: { channels: 2, kbps: 96, rms: 0.14 },
  "music-paddock": { channels: 2, kbps: 96, rms: 0.14 },
  "v10-idle": LOOP,
  "v10-low": LOOP,
  "v10-high": LOOP,
  "v10-launch": SHOT,
  "v10-downshift": SHOT,
  "car-drop": SHOT,
  "wheel-gun": { ...SHOT, peak: 0.5 },
  "air-jack": { ...SHOT, peak: 0.5 },
  garage: LOOP,
  "pass-by": SHOT,
};
const RATE = 44100;
const KINDS = [".wav", ".flac", ".mp3", ".ogg"];

/** What a line of licences.txt says about a sound: its very name (its ending too, or not), a `:`, `=` or dash, then
    the source and licence. Undefined when it is about something else, or says there is none. */
function says(line, id) {
  const m = /^(.+?)(?:\.\w{3,4})?\s*(?::|=|\s[-–—])\s*(.*)$/.exec(line);
  if (!m || m[1].trim().toLowerCase() !== id) return undefined;
  const about = m[2].trim();
  return about.length < 3 || /^(no|none|unknown|todo|tbd|\?)/i.test(about) ? undefined : about;
}

/** Whether two folders have nothing to do with each other: neither is the other, or inside it. */
export function apart(a, b) {
  const inside = (x, y) => {
    const r = relative(x, y);
    return r === "" || (!r.startsWith("..") && !isAbsolute(r));
  };
  return !inside(resolve(a), resolve(b)) && !inside(resolve(b), resolve(a));
}

/** Which of the folder's files are sounds the site knows, and which of those have a licence line. */
export function plan(files, licences) {
  const lines = licences.split(/\r?\n/).map((l) => l.trim());
  const out = { make: [], unlicensed: [], unknown: [] };
  for (const file of files) {
    const { name, ext } = parse(file);
    if (!KINDS.includes(ext.toLowerCase())) continue;
    const id = name.trim().toLowerCase();
    if (!Object.hasOwn(SPECS, id)) out.unknown.push(file);
    else {
      const said = lines.map((l) => says(l, id)).find(Boolean);
      if (!said) out.unlicensed.push(file);
      else if (!out.make.some((m) => m.name === id)) out.make.push({ name: id, file, said });
    }
  }
  return out;
}

/** The sound at the loudness asked for, never clipping, without the silence before it if asked. */
export function level(channels, { rms, peak, trim }) {
  let top = 0;
  let sum = 0;
  for (const c of channels)
    for (const x of c) {
      top = Math.max(top, Math.abs(x));
      sum += x * x;
    }
  if (top === 0) return channels;
  const is = Math.sqrt(sum / (channels.length * channels[0].length));
  const gain = Math.min(peak ? peak / top : rms / is, 0.95 / top);
  let from = 0;
  if (trim) while (from < channels[0].length && channels.every((c) => Math.abs(c[from]) < 0.01 * top)) from++;
  return channels.map((c) => c.subarray(from).map((x) => x * gain));
}

export function mp3(channels, kbps) {
  const enc = new Mp3Encoder(channels.length, RATE, kbps);
  const pcm = channels.map((c) => Int16Array.from(c, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767)));
  const out = [];
  for (let i = 0; i < pcm[0].length; i += 1152) out.push(Buffer.from(enc.encodeBuffer(...pcm.map((c) => c.subarray(i, i + 1152)))));
  out.push(Buffer.from(enc.flush()));
  return Buffer.concat(out);
}

async function main() {
  const from = resolve(process.argv[2] ?? join(homedir(), "Documents", "Portfolio sounds"));
  const to = resolve(process.argv[3] ?? "src/lap/sound/files");
  const list = join(from, "licences.txt");
  const { make, unlicensed, unknown } = plan(readdirSync(from), existsSync(list) ? readFileSync(list, "utf8") : "");
  for (const f of unknown) console.log(`left out, not a name the site knows: ${f}`);
  for (const f of unlicensed) console.log(`left out, no line in licences.txt that begins with its name: ${f}`);
  mkdirSync(to, { recursive: true });
  if (!apart(realpathSync(from), realpathSync(to))) throw new Error("The site's copies can't go in with the originals: they would replace them.");
  for (const f of readdirSync(to)) if (Object.hasOwn(SPECS, parse(f).name) && f.endsWith(".mp3") && !make.some((m) => `${m.name}.mp3` === f)) rmSync(join(to, f));
  if (!make.length) return console.log(`nothing to make from ${from}`);

  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
  try {
    const page = await browser.newPage();
    let bytes = Buffer.alloc(0);
    await page.route("**/*", (r) => (r.request().url().endsWith("/sound") ? r.fulfill({ body: bytes }) : r.fulfill({ contentType: "text/html", body: "" })));
    await page.goto("http://sounds.localhost/");
    for (const { name, file, said } of make) {
      const spec = SPECS[name];
      try {
      bytes = readFileSync(join(from, file));
      const parts = await page.evaluate(
        async ({ rate, channels }) => {
          const data = await (await fetch("/sound")).arrayBuffer();
          const b = await new OfflineAudioContext(channels, 1, rate).decodeAudioData(data);
          const ctx = new OfflineAudioContext(channels, Math.ceil(b.duration * rate), rate);
          const s = new AudioBufferSourceNode(ctx, { buffer: b });
          s.connect(ctx.destination);
          s.start();
          const out = await ctx.startRendering();
          return Array.from({ length: channels }, (_, c) => {
            const raw = new Uint8Array(out.getChannelData(c).buffer);
            let text = "";
            for (let i = 0; i < raw.length; i += 32768) text += String.fromCharCode(...raw.subarray(i, i + 32768));
            return btoa(text);
          });
        },
        { rate: RATE, channels: spec.channels },
      );
      const samples = parts.map((p) => {
        const raw = Buffer.from(p, "base64");
        return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
      });
      const done = mp3(level(samples, spec), spec.kbps);
      writeFileSync(join(to, `${name}.mp3`), done);
      console.log(`${name}.mp3  ${(samples[0].length / RATE).toFixed(1)} s  ${(done.length / 1024).toFixed(0)} KB  (${said})`);
      } catch (e) {
        // The rest are still made.
        rmSync(join(to, `${name}.mp3`), { force: true });
        process.exitCode = 1;
        console.error(`${file} can't be read as sound, so it is left out: ${String(e.message).split("\n")[0]}`);
      }
    }
  } finally {
    await browser.close();
  }
  console.log("Add each one's source and licence (from licences.txt) to the README's credits: a test checks they are there.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
