import { existsSync, readFileSync, statSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { site } from "../src/content";
import { renderLapHead } from "../src/lap/render";
import { renderHead } from "../src/render";

describe.each([
  ["the lap", renderLapHead],
  ["the basic page", renderHead],
])("the icons and the share image on %s", (_, head) => {
  const html = () => head();

  it("names its icons, and each is there", () => {
    for (const file of ["favicon.ico", "favicon.svg", "apple-touch-icon.png"]) {
      expect(html()).toContain(`href="${file}"`);
      expect(existsSync(`public/${file}`), file).toBe(true);
    }
  });

  it("gives link previews an image by its full address, its size and what it shows", () => {
    expect(html()).toContain(`<meta property="og:image" content="${site.url}/og.jpg">`);
    expect(html()).toContain('<meta property="og:image:width" content="1200">');
    expect(html()).toContain('<meta property="og:image:height" content="630">');
    expect(html()).toContain(`<meta property="og:image:alt" content="${site.shareAlt}">`);
    expect(html()).toContain('<meta name="twitter:card" content="summary_large_image">');
  });
});

describe("the icon and share files", () => {
  it("are the sizes they say they are", async () => {
    const og = await sharp("public/og.jpg").metadata();
    expect([og.format, og.width, og.height]).toEqual(["jpeg", 1200, 630]);
    // Some chat apps skip a preview image over 300 KB.
    expect(statSync("public/og.jpg").size).toBeLessThan(300_000);
    const touch = await sharp("public/apple-touch-icon.png").metadata();
    expect([touch.width, touch.height, touch.hasAlpha]).toEqual([180, 180, false]);
    const ico = readFileSync("public/favicon.ico");
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 2]);
    expect([ico[6], ico[22]]).toEqual([16, 32]);
  });

  it("the not-found page has the icon too", () => {
    expect(readFileSync("public/404.html", "utf8")).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml">');
  });
});
