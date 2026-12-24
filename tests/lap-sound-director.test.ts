import { describe, expect, it, vi } from "vitest";
import { globalT } from "../src/lap/chapters";
import { createDirector } from "../src/lap/sound/director";
import { STOP_IDS } from "../src/lap/sound/mix";
import type { Sound } from "../src/lap/sound/sound";

const at = (id: string, local: number) => globalT(STOP_IDS.indexOf(id as never), local);
const make = () => {
  const sound = { song: true, mood: vi.fn(), cutoff: vi.fn(), hat: vi.fn(), engine: vi.fn(), ambience: vi.fn(), play: vi.fn(), hush: vi.fn(), fade: vi.fn(), paddock: vi.fn() };
  return { sound, director: createDirector(sound as unknown as Sound, 3) };
};
const still = { lit: 0, gone: 0, black: 0 };

describe("the director", () => {
  it("starts without a sound of its own: no beeps at the grid", () => {
    const { sound, director } = make();
    director.begin(0);
    director.update({ t: 0, velocity: 0, launch: still, since: NaN });
    expect(sound.play).not.toHaveBeenCalled();
  });

  it("has the paddock's song in the paddock, and nowhere else", () => {
    for (const id of STOP_IDS)
      for (const local of [0.02, 0.5, 0.98]) {
        const { sound, director } = make();
        director.begin(at(id, local));
        director.update({ t: at(id, local), velocity: 0, launch: still, since: NaN });
        expect(sound.paddock, `${id} ${local}`).toHaveBeenLastCalledWith(id === "paddock");
      }
  });

  it("turns the launch down as the picture goes to black, and lets it go if it is undone", () => {
    const { sound, director } = make();
    const t = at("contact", 0.95);
    const go = (gone: number, black: number) => director.update({ t, velocity: 0, launch: { lit: 0, gone, black }, since: NaN });
    director.begin(t);
    director.update({ t, velocity: 0, launch: { ...still, lit: 5 }, since: NaN });
    sound.hush.mockClear();
    go(0.1, 0);
    expect(sound.play).toHaveBeenLastCalledWith("launch");
    expect(sound.fade).not.toHaveBeenCalledWith("launch", expect.closeTo(0, 1));
    go(9, 0.4);
    expect(sound.fade).toHaveBeenLastCalledWith("launch", 0.6);
    go(20, 1);
    expect(sound.fade).toHaveBeenLastCalledWith("launch", 0);
    expect(sound.hush).not.toHaveBeenCalled();
    go(15, 0.8);
    expect(sound.hush).toHaveBeenLastCalledWith("launch");
  });
});
