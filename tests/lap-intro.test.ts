import { describe, expect, it } from "vitest";
import { site } from "../src/content";
import { LAMPS, lampsAt } from "../src/lap/intro";
import { renderLapBody } from "../src/lap/render";

describe("the startup screen", () => {
  it("lights its lamps with what has loaded, the last only when all of it is in", () => {
    expect(lampsAt(0)).toBe(0);
    expect(lampsAt(0.5)).toBe(7);
    expect(lampsAt(0.999)).toBe(LAMPS - 1);
    expect(lampsAt(1)).toBe(LAMPS);
    expect(lampsAt(1.4)).toBe(LAMPS);
  });
  it("says only what the page says, and isn't read twice", () => {
    const body = renderLapBody();
    const intro = body.slice(body.indexOf('<div class="intro"'), body.indexOf('<nav class="map"'));
    expect(intro).toContain('aria-hidden="true"');
    expect(intro).toContain(site.name);
    expect(intro).toContain(site.role);
    expect(intro).not.toMatch(/<(a|button)\b/);
  });
});
