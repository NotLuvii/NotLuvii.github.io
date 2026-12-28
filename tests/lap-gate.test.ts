import { describe, expect, it, vi } from "vitest";
import { GATE } from "../src/lap/gate";

type Env = { reduced?: boolean; webgl2?: boolean; exts?: string[]; throws?: boolean; search?: string; hash?: string };

/** Run the inline gate against a fake browser; returns the spy on location.replace. */
function run({ reduced = false, webgl2 = true, exts = ["EXT_color_buffer_float"], throws = false, search = "", hash = "" }: Env = {}) {
  const replace = vi.fn();
  const matchMedia = (q: string) => ({ matches: reduced && q.includes("prefers-reduced-motion: reduce") });
  const dataset: { intro?: string; scene?: string } = {};
  const document = {
    documentElement: { dataset },
    createElement: () => ({
      getContext: (kind: string) => {
        if (throws) throw new Error("no GPU");
        return kind === "webgl2" && webgl2 ? { getExtension: (n: string) => (exts.includes(n) ? {} : null) } : null;
      },
    }),
  };
  const later: (() => void)[] = [];
  new Function("matchMedia", "document", "location", "URLSearchParams", "setTimeout", GATE)(matchMedia, document, { search, hash, replace }, URLSearchParams, (f: () => void) => later.push(f));
  return Object.assign(replace, { dataset, later: () => later.forEach((f) => f()) });
}

describe("the gate", () => {
  it("lets a capable browser stay on the lap", () => {
    expect(run()).not.toHaveBeenCalled();
  });

  it("sends reduced motion to the basic page, keeping the place", () => {
    expect(run({ reduced: true, hash: "#paddock" })).toHaveBeenCalledWith("basic.html#paddock");
  });

  it("never lets ?force3d override reduced motion", () => {
    expect(run({ reduced: true, search: "?force3d" })).toHaveBeenCalledWith("basic.html");
  });

  it("sends a browser without WebGL2 to the basic page, unless ?force3d", () => {
    expect(run({ webgl2: false })).toHaveBeenCalledWith("basic.html");
    expect(run({ webgl2: false, search: "?force3d" })).not.toHaveBeenCalled();
  });

  it("accepts half-float targets", () => {
    expect(run({ exts: ["EXT_color_buffer_half_float"] })).not.toHaveBeenCalled();
  });

  it("sends a browser with no float targets to the basic page", () => {
    expect(run({ exts: [] })).toHaveBeenCalledWith("basic.html");
  });

  it("sends a browser whose canvas throws to the basic page", () => {
    expect(run({ throws: true })).toHaveBeenCalledWith("basic.html");
  });

  it("puts the startup screen up for a visit that begins at the grid, and only then", () => {
    expect(run().dataset.intro).toBe("");
    for (const env of [{ hash: "#paddock" }, { search: "?s=4" }, { search: "?chapter=paddock" }, { search: "?still" }, { search: "?force3d" }, { search: "?clean" }, { reduced: true }, { webgl2: false }, { throws: true }])
      expect(run(env).dataset.intro, JSON.stringify(env)).toBeUndefined();
    expect(run({ search: "?force3d&intro" }).dataset.intro).toBe("");
    expect(run({ search: "?force3d&intro", hash: "#paddock" }).dataset.intro).toBeUndefined();
  });

  it("takes it down again if the lap's script never comes", () => {
    const gone = run();
    gone.later();
    expect(gone.dataset.intro).toBeUndefined();
    const here = run();
    here.dataset.scene = "loading";
    here.later();
    expect(here.dataset.intro).toBe("");
  });
});
