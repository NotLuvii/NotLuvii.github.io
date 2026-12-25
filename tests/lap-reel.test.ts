import { describe, expect, it } from "vitest";
import { createReel, type Picture } from "../src/lap/reel";

/* Which of a recording's frames are unpacked, and which is shown: never on the page's own time, never one further
   from what is wanted than the one on show. */

const picture = () => {
  const p = { closed: false, close: () => void (p.closed = true) };
  return p as typeof p & Picture;
};
/** An unpacker whose jobs finish when the test says so. */
function bench() {
  const jobs: { frame: number; done(p?: ReturnType<typeof picture>): Promise<void> }[] = [];
  const reel = createReel<ReturnType<typeof picture>>((frame) => new Promise((ok, no) => jobs.push({ frame, done: async (p) => (p ? ok(p) : no(new Error("no"))), })));
  return { jobs, reel, asked: () => jobs.map((j) => j.frame) };
}
const all = (n: number) => Array.from({ length: n }, () => true);
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("a recording's reel", () => {
  it("unpacks what is wanted, and shows it once it is there", async () => {
    const { reel, jobs, asked } = bench();
    expect(reel.want(5, all(20))).toBeUndefined();
    expect(asked()[0]).toBe(5);
    const five = picture();
    await jobs[0].done(five);
    await settle();
    expect(reel.want(5, all(20))).toEqual({ frame: 5, picture: five });
    // Once is enough.
    expect(reel.want(5, all(20))).toBeUndefined();
  });

  it("has the next one ready, the way the reader goes", async () => {
    const { reel, jobs, asked } = bench();
    reel.want(5, all(20));
    await jobs[0].done(picture());
    await settle();
    reel.want(6, all(20));
    await settle();
    expect(asked()).toEqual([5, 6, 7]);
    reel.want(5, all(20));
    expect(asked().length).toBeLessThanOrEqual(4);
  });

  it("never has more than two at once, however fast the reader goes", () => {
    const { reel, jobs } = bench();
    for (let i = 0; i < 40; i++) reel.want(i, all(60));
    expect(jobs.length).toBe(2);
  });

  it("shows one that comes late only if it is nearer than what is on show, and closes the ones it lets go", async () => {
    const { reel, jobs } = bench();
    reel.want(10, all(60));
    const ten = picture();
    await jobs[0].done(ten);
    await settle();
    expect(reel.want(10, all(60))?.frame).toBe(10);
    reel.want(12, all(60));
    const twelve = picture();
    // The reader turned back before it came.
    reel.want(9, all(60));
    await jobs.find((j) => j.frame === 12)!.done(twelve);
    await settle();
    expect(reel.want(10, all(60))).toBeUndefined();
    reel.clear();
    // The one on show stays: the screen keeps its picture, and needs it again after a lost GPU context.
    expect([ten.closed, twelve.closed]).toEqual([false, true]);
  });

  it("asks for the nearest one that has been fetched, and for one that failed not again and again", async () => {
    const { reel, jobs, asked } = bench();
    const ready = all(20).map((_, i) => i % 4 === 0);
    reel.want(5, ready);
    expect(asked()).toEqual([4]);
    await jobs[0].done();
    await settle();
    reel.want(5, ready);
    expect(asked().filter((f) => f === 4)).toHaveLength(1);
  });

  it("drops what comes after it was let go", async () => {
    const { reel, jobs } = bench();
    reel.want(3, all(9));
    reel.clear();
    const late = picture();
    await jobs[0].done(late);
    await settle();
    expect(late.closed).toBe(true);
    expect(reel.want(3, all(9))).toBeUndefined();
  });
});
