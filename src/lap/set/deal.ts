/* Which of the car's lines are lit: a random number of them, and not the same ones for long. Each has a while of its
   own, then gives way to another; every section deals them afresh. Lines come in pairs, one for each side of the car. */

/** The fewest, and the most: few enough that the bodywork is what is seen. Two or more are on both sides of the car. */
export const [FEWEST, MOST] = [1, 3];
/** How long one stays lit, in seconds: at least, and up to so much more. */
const [STAYS, LONGER] = [2.2, 5];
/** How long one takes to come or go, in seconds. */
const FADES = 0.45;

export function createDeal(lines: number, random: () => number = Math.random) {
  const lit = new Float32Array(lines);
  /** For each lit line, how long it has left; 0 for the others. */
  const left = new Float32Array(lines);
  let count = 0;
  const whole = (n: number) => Math.min(n - 1, Math.floor(random() * n));
  const life = () => STAYS + LONGER * random();
  const wanted = () => [...left.keys()].filter((i) => left[i] > 0);
  /** Lights one more of those that are out: on the side of the car that has too few, if one has. */
  const light = () => {
    const on = wanted();
    const few = [0, 1].find((side) => on.filter((i) => i % 2 === side).length < 1);
    const out = [...left.keys()].filter((i) => left[i] <= 0 && (few === undefined || i % 2 === few));
    if (out.length) left[out[whole(out.length)]] = life();
  };
  const choose = () => (count = FEWEST + whole(MOST - FEWEST + 1));
  const deal = (now = false) => {
    choose();
    left.fill(0);
    while (wanted().length < count) light();
    if (now) lit.set(left.map((l) => Number(l > 0)));
  };
  deal(true);
  return {
    /** How bright each line is, 0–1. */
    lit,
    get count() {
      return count;
    },
    wanted,
    /** Another number of them, others than before. `now`: there at once. */
    again: deal,
    step(dt: number): void {
      dt = Math.min(Math.max(dt, 0), 0.1);
      let gone = false;
      for (const i of wanted()) if ((left[i] = Math.max(0, left[i] - dt)) === 0) gone = true;
      // One's time is up: how many there are may change with it.
      if (gone) {
        const was = count;
        choose();
        count = Math.max(was - 1, Math.min(was + 1, count));
        while (wanted().length < count) light();
        for (const i of wanted().slice(0, Math.max(0, wanted().length - count))) if (count < 2 || wanted().filter((k) => k % 2 === i % 2).length > 1) left[i] = 0;
        count = wanted().length;
      }
      const by = dt / FADES;
      for (let i = 0; i < lines; i++) lit[i] += Math.max(-by, Math.min(by, Number(left[i] > 0) - lit[i]));
    },
  };
}
