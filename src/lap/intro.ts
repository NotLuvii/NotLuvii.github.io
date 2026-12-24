/* The startup screen: the visitor's name behind a race wheel's rev lights, which come on as the lap loads. It
   goes when they start (with sound or without), scroll, or move the focus into the page; for one who has
   chosen before, by itself. Only on a visit that begins at the grid (gate.ts puts it up before the first paint).
   Nothing waits for it: the page is all there behind it, and to a screen reader it isn't there at all. */

export const LAMPS = 15;
/** The least time between two lamps, so that a fast load still sweeps up through them. */
const STEP_MS = 40;
/** How long all of them hold before it starts by itself. */
const HOLD_MS = 450;
/** As long as its way out (lap.css, intro-go). */
const GO_MS = 950;

/** How many lamps a share of the loading lights: the last only when all of it is in. */
export const lampsAt = (share: number) => Math.floor(Math.min(1, Math.max(0, share)) * LAMPS + 1e-6);

export function mountIntro(doc: Document, o: { progress(): number; ready: Promise<void>; chosen: boolean }): void {
  const html = doc.documentElement;
  if (html.dataset.intro === undefined) return;
  const lights = doc.querySelector<HTMLElement>("[data-revs]");
  const track = doc.getElementById("track");
  let left = false;

  const done = () => {
    delete html.dataset.intro;
  };
  const leave = (at?: "once") => {
    if (left) return;
    left = true;
    removeEventListener("scroll", onScroll);
    doc.removeEventListener("focusin", onFocus);
    doc.removeEventListener("click", onClick);
    if (at === "once") return done();
    html.dataset.intro = "going";
    setTimeout(done, GO_MS);
  };
  const onScroll = () => {
    if (scrollY > 0) leave();
  };
  const onFocus = (e: Event) => {
    if (track?.contains(e.target as Node)) leave();
  };
  const onClick = (e: Event) => {
    if ((e.target as Element | null)?.closest?.("[data-enter], [data-sound]")) leave();
  };
  // A reload further down the lap: straight back to it.
  if (scrollY > 0) return leave("once");
  addEventListener("scroll", onScroll, { passive: true });
  doc.addEventListener("focusin", onFocus);
  doc.addEventListener("click", onClick);

  let over = false;
  void o.ready.then(() => (over = true));
  let lit = 0;
  let last = 0;
  const tick = (now: number) => {
    if (left) return;
    if (lit < (over ? LAMPS : lampsAt(o.progress())) && now - last >= STEP_MS) {
      lights?.style.setProperty("--lit", String(++lit));
      last = now;
    }
    if (lit < LAMPS) requestAnimationFrame(tick);
    else if (o.chosen) setTimeout(leave, HOLD_MS);
    else lights?.setAttribute("data-full", "");
  };
  requestAnimationFrame(tick);
}
