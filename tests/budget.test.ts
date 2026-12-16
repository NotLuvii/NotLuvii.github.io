import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { gzipSize, initialScripts } from "../tools/budget.mjs";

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

  it("measures gzip at level 9, as a static host serves it", () => {
    const buf = Buffer.from("const a = 1;\n".repeat(500));
    expect(gzipSize(buf)).toBe(gzipSync(buf, { level: 9 }).length);
    expect(gzipSize(buf)).toBeLessThan(buf.length);
  });
});
