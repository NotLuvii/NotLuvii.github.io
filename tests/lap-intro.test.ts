import { describe, expect, it } from "vitest";
import { site } from "../src/content";
import { LAMPS, lampsAt, scrolls } from "../src/lap/intro";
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
  it("holds the wheel, a swipe and the keys that scroll, and lets the ones that move about it through", () => {
    const key = (k: string, more = {}) => ({ type: "keydown", key: k, ctrlKey: false, metaKey: false, altKey: false, ...more });
    for (const e of [{ type: "wheel" }, { type: "touchmove" }, ...["ArrowDown", "PageDown", "End", "ArrowUp", "PageUp", "Home"].map((k) => key(k))]) expect(scrolls(e), JSON.stringify(e)).toBe(true);
    // Tab reaches the choice, Enter and Space press it, and the browser keeps its zoom and its own keys.
    for (const e of [key("Tab"), key("Enter"), key(" "), key("Escape"), key("ArrowDown", { altKey: true }), { type: "wheel", ctrlKey: true }]) expect(scrolls(e), JSON.stringify(e)).toBe(false);
  });
});
