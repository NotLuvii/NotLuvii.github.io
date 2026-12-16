import { describe, expect, it, vi } from "vitest";
import { GATE } from "../src/lap/gate";

type Env = { reduced?: boolean; webgl2?: boolean; exts?: string[]; throws?: boolean; search?: string; hash?: string };

/** Run the inline gate against a fake browser; returns the spy on location.replace. */
function run({ reduced = false, webgl2 = true, exts = ["EXT_color_buffer_float"], throws = false, search = "", hash = "" }: Env = {}) {
  const replace = vi.fn();
  const matchMedia = (q: string) => ({ matches: reduced && q.includes("prefers-reduced-motion: reduce") });
  const document = {
    createElement: () => ({
      getContext: (kind: string) => {
        if (throws) throw new Error("no GPU");
        return kind === "webgl2" && webgl2 ? { getExtension: (n: string) => (exts.includes(n) ? {} : null) } : null;
      },
    }),
  };
  new Function("matchMedia", "document", "location", "URLSearchParams", GATE)(matchMedia, document, { search, hash, replace }, URLSearchParams);
  return replace;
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
});
