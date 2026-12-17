import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { gzipSize, initialScripts, problems } from "../tools/budget.mjs";

describe("the initial-JS budget", () => {
  it("counts every script fetched before the first frame, in order, and nothing inline", () => {
    const html = `<!doctype html><head>
      <script>location.hash</script>
      <script type="module" crossorigin src="./assets/main-abc.js"></script>
      <link rel="modulepreload" crossorigin href="./assets/three-def.js">
      <link rel="stylesheet" href="./assets/main.css">
      <link rel="modulepreload" href="./assets/chapters-123.js">
      </head><body>
      <script src="vendor/detectors.js" defer></script>
      <script type="module">import("./later.js")</script>
      </body>`;
    expect(initialScripts(html)).toEqual(["./assets/main-abc.js", "./assets/three-def.js", "./assets/chapters-123.js", "vendor/detectors.js"]);
  });

  it("rejects an initial script that carries the glTF loader or GSAP, and nothing else", () => {
    // glTF extension names survive minification, so they mark the loader wherever it ends up.
    const loader = Buffer.from('const E={KHR_MATERIALS_EMISSIVE_STRENGTH:"KHR_materials_emissive_strength"};');
    expect(problems(loader)).toEqual([expect.stringMatching(/glTF loader/)]);
    expect(problems(Buffer.from('import{gsap as t}from"./gsap-abc.js";'))).toEqual([expect.stringMatching(/GSAP/)]);
    expect(problems(Buffer.from('this.transcoderPath+"basis_transcoder.js"'))).toEqual([expect.stringMatching(/KTX2 loader/)]);
    expect(problems(Buffer.from("const a = 1;"))).toEqual([]);
  });

  it("rejects an initial script that carries the depth of field, which loads after the first frame", () => {
    expect(problems(Buffer.from('const f=`precision highp float;\n#define PASS_DOF\nuniform float uFocus;`;'))).toEqual([expect.stringMatching(/depth of field/)]);
  });

  it("rejects an initial script that carries the streaks, which load after the first frame", () => {
    expect(problems(Buffer.from('const f=`#define PASS_STREAKS\nuniform sampler2D tColor;`;'))).toEqual([expect.stringMatching(/streaks/)]);
  });

  it("rejects an initial script that carries the checker, which loads when its sheet first opens", () => {
    expect(problems(Buffer.from('l.className="try-issues";'))).toEqual(["The checker is in the lap's initial scripts; it loads when its sheet first opens."]);
  });

  it("rejects an initial script that carries the screens, which load after the surfaces", () => {
    expect(problems(Buffer.from('t.name=`recording:${e.name}`;'))).toEqual(["The screens are in the lap's initial scripts; they load after the surfaces."]);
  });

  it("measures gzip at level 9, as a static host serves it", () => {
    const buf = Buffer.from("const a = 1;\n".repeat(500));
    expect(gzipSize(buf)).toBe(gzipSync(buf, { level: 9 }).length);
    expect(gzipSize(buf)).toBeLessThan(buf.length);
  });
});
