/* The startup screen: the visitor's name behind a race wheel's rev lights, which come on as the lap loads. It
   asks every visitor, every time, to enter with sound or without, and stands until they do: the wheel, a swipe
   and the keys that scroll only point at the choice. The scroll bar, or the focus moving into the page, goes past
   it. Only on a visit that begins at the grid (gate.ts puts it up before the first paint).
   Nothing waits for it: the page is all there behind it, and to a screen reader it isn't there at all. */

export const LAMPS = 15;
/** The least time between two lamps, so that a fast load still sweeps up through them. */
const STEP_MS = 40;
/** As long as its way out (lap.css, intro-go). */
const GO_MS = 950;

/** How many lamps a share of the loading lights: the last only when all of it is in. */
export const lampsAt = (share: number) => Math.floor(Math.min(1, Math.max(0, share)) * LAMPS + 1e-6);

const KEYS = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"]);
/** Whether this would scroll the page (and not zoom it, or press something). */
export function scrolls(e: { type: string; key?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return e.type === "wheel" || e.type === "touchmove" || (e.type === "keydown" && KEYS.has(e.key ?? ""));
}

export function mountIntro(doc: Document, o: { progress(): number; ready: Promise<void> }): void {
  const html = doc.documentElement;
  if (html.dataset.intro === undefined) return;
  const lights = doc.querySelector<HTMLElement>("[data-revs]");
  const track = doc.getElementById("track");
  const card = doc.querySelector<HTMLElement>("[data-entry]");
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
    for (const type of ["wheel", "touchmove", "keydown"]) removeEventListener(type, hold);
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
  const hold = (e: Event) => {
    // Two fingers zoom, and Space presses a button the focus is on.
    if ("touches" in e && (e as TouchEvent).touches.length > 1) return;
    const space = (e as KeyboardEvent).key === " " && !(e.target as Element | null)?.closest?.("a, button");
    if (!space && !scrolls(e)) return;
    if (e.cancelable) e.preventDefault();
    if (card && !card.hidden) card.dataset.nudge = "";
  };
  card?.addEventListener("animationend", () => delete card.dataset.nudge);
  // A reload further down the lap: straight back to it.
  if (scrollY > 0) return leave("once");
  addEventListener("scroll", onScroll, { passive: true });
  doc.addEventListener("focusin", onFocus);
  doc.addEventListener("click", onClick);
  for (const type of ["wheel", "touchmove", "keydown"]) addEventListener(type, hold, { passive: false });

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
    else lights?.setAttribute("data-full", "");
  };
  requestAnimationFrame(tick);
}
