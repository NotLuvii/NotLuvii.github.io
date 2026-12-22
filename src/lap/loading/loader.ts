/** The veil's fade, in ms (the same as its transition in lap.css). */
const FADE_MS = 600;

/** The bar in the header and the veil over the scene while the visitor's first chapter loads. The bar
    counts what has really arrived. The scene comes in once all of that chapter has settled, or `capMs`
    after the first frame, whichever is first; the text is above the veil and reads throughout. */
export function mountLoader(
  doc: Document,
  opts: {
    /** 0–1 of the first chapter's bytes that are in. */
    progress(): number;
    /** The first chapter's parts have all settled. */
    settled: Promise<void>;
    /** The first frame is drawn. */
    firstFrame: Promise<void>;
    capMs?: number;
  },
): { ready: Promise<void>; gone: Promise<void> } {
  const html = doc.documentElement;
  const el = doc.querySelector<HTMLElement>("[data-loader]");
  const value = el?.querySelector<HTMLElement>(".loader-value");
  const veil = doc.querySelector<HTMLElement>("[data-veil]");
  html.dataset.scene = "loading";

  let shown = 0;
  let over = false;
  const show = () => {
    const share = Math.min(1, Math.max(0, opts.progress()));
    el?.style.setProperty("--loaded", String(share));
    const percent = Math.floor(share * 100);
    if (percent === shown) return;
    shown = percent;
    el?.setAttribute("aria-valuenow", String(percent));
    if (value) value.textContent = `${percent}%`;
  };
  const tick = () => {
    if (over) return;
    show();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const capMs = opts.capMs ?? 3000;
  const capped = opts.firstFrame.then(() => new Promise<void>((r) => setTimeout(r, capMs)));
  const ready = Promise.race([opts.settled, capped]).then(() => {
    over = true;
    // What arrived, no more: 100 only when it all did.
    show();
    html.dataset.scene = "ready";
    performance.mark("lap:scene-ready");
  });
  const gone = ready
    .then(() => new Promise<void>((r) => setTimeout(r, FADE_MS)))
    .then(() => {
      if (el) el.hidden = true;
      if (veil) veil.hidden = true;
    });
  return { ready, gone };
}
