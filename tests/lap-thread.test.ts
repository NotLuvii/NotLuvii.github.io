import { describe, expect, it } from "vitest";
import { thread } from "../src/content";
import { chapterStart, globalT } from "../src/lap/chapters";
import { READING } from "../src/lap/screens";
import { threadAt, wordScale } from "../src/lap/thread";

const s1End = globalT(1, READING["scam-detection"][1]);
const s2End = globalT(2, READING["resume-analyzer"][1]);

describe("the thread", () => {
  it("carries nothing before Sector 1's screen is read, or once Sector 3's is", () => {
    expect(threadAt(s1End - 0.002)).toEqual([]);
    expect(threadAt(globalT(3, READING["vehicle-counter"][0]) + 0.001)).toEqual([]);
  });

  it("carries the caught phrases up to the line, and the matched skills after it", () => {
    expect(threadAt(chapterStart(2) - 0.001).map((c) => c.text)).toEqual([...thread.phrases]);
    expect(threadAt(chapterStart(2) + 0.001).map((c) => c.text)).toEqual([...thread.skills]);
  });

  it("turns the skills into boxes at the line into Sector 3", () => {
    expect(threadAt(s2End + 0.001).map((c) => c.text)).toEqual([...thread.skills]);
    const boxes = threadAt(chapterStart(3) + 0.001);
    expect(boxes.every((c) => c.box && c.text === "")).toBe(true);
    expect(boxes).toHaveLength(thread.skills.length);
  });

  it("rides ahead of the camera, in order", () => {
    const c = threadAt(chapterStart(2) - 0.001);
    for (let i = 1; i < c.length; i++) expect(c[i].u).toBeGreaterThan(c[i - 1].u);
  });

  it("keeps every word readable: full size within 25 m, never below 85% farther off", () => {
    expect(wordScale(10)).toBe(1);
    expect(wordScale(25)).toBe(1);
    expect(wordScale(28)).toBeLessThan(1);
    expect(wordScale(85)).toBeGreaterThanOrEqual(0.85);
    expect(wordScale(1000)).toBe(0.85);
  });

  it("carries nothing while the tower is read: it lists the skills itself then", () => {
    const [from, to] = READING["resume-analyzer"];
    expect(threadAt(globalT(2, from + 0.01))).toEqual([]);
    expect(threadAt(globalT(2, (from + to) / 2))).toEqual([]);
    expect(threadAt(globalT(2, from - 0.01)).map((c) => c.text)).toEqual([...thread.skills]);
  });
});
