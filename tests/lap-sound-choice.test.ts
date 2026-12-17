import { describe, expect, it } from "vitest";
import { CHOICE_KEY, readChoice, writeChoice } from "../src/lap/sound/choice";

/** A storage holding `items`, which can be told to throw the way a blocked one does. */
function storage(items: Record<string, string> = {}, broken = false) {
  return {
    items,
    getItem(k: string) {
      if (broken) throw new DOMException("blocked", "SecurityError");
      return k in items ? items[k] : null;
    },
    setItem(k: string, v: string) {
      if (broken) throw new DOMException("blocked", "SecurityError");
      items[k] = v;
    },
  };
}

describe("the visitor's sound choice, kept on the device", () => {
  it("reads on and off back", () => {
    expect(readChoice(storage({ [CHOICE_KEY]: "on" }))).toBe("on");
    expect(readChoice(storage({ [CHOICE_KEY]: "off" }))).toBe("off");
  });

  it("reads nothing for a first visit, a stray value, no storage or a blocked one", () => {
    expect(readChoice(storage())).toBeUndefined();
    expect(readChoice(storage({ [CHOICE_KEY]: "loud" }))).toBeUndefined();
    expect(readChoice(null)).toBeUndefined();
    expect(readChoice(storage({}, true))).toBeUndefined();
  });

  it("stores the choice under lap-sound", () => {
    const s = storage();
    writeChoice(s, "on");
    expect(CHOICE_KEY).toBe("lap-sound");
    expect(s.items).toEqual({ "lap-sound": "on" });
  });

  it("returns quietly when there's no storage or it's blocked", () => {
    expect(() => writeChoice(null, "off")).not.toThrow();
    expect(() => writeChoice(storage({}, true), "off")).not.toThrow();
  });
});
