/* A project opens where it is seen: a press on its name, the car or its screen goes to its page, as its button does.
   The button is there for the keyboard, for screen readers and for whoever looks for one; this is the shortcut. */

/** What a press on keeps for itself. */
const OWN = "a, button, input, textarea, select, label, dialog, .hud, .map, .intro, [data-slow]";
/** Further than this between press and release (CSS pixels), and it was a drag. */
const SLACK = 8;

/** The project on show that a press on `target` would open, by its panel. Its words can be selected, so of those only
    the name counts. None while the car drives from one to the next. */
export function pickAt(target: Element | null, doc: Document = document): HTMLElement | null {
  if (!target || target.closest(OWN)) return null;
  if (target.closest(".words") && !target.closest("[data-name]")) return null;
  const html = doc.documentElement;
  if (html.hasAttribute("data-intro") || html.hasAttribute("data-dialog")) return null;
  return doc.querySelector<HTMLElement>(".panel[data-on][data-project]");
}

/** Goes to a project's page. The lap's address says first which project that was, so that coming back lands there. */
function open(id: string): void {
  mark(id);
  location.assign(`${id}.html`);
}
const mark = (id: string) => history.replaceState(history.state, "", `${location.pathname}${location.search}#${id}`);

/** `marks`: the address follows, as only the lap has a place for each project. */
export function bindPicks(doc: Document = document, marks = true): void {
  let down: { x: number; y: number } | undefined;
  doc.addEventListener("pointerdown", (e) => (down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : undefined), { passive: true });
  doc.addEventListener("click", (e) => {
    const from = down;
    down = undefined;
    if (!from || e.defaultPrevented || Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLACK) return;
    const s = doc.getSelection();
    if (s && !s.isCollapsed) return;
    const panel = pickAt(e.target as Element | null, doc);
    if (!panel) return;
    if (marks) open(panel.dataset.project!);
    else location.assign(`${panel.dataset.project}.html`);
  });
  if (marks)
    doc.addEventListener("click", (e) => {
      const link = (e.target as Element | null)?.closest<HTMLAnchorElement>("a[data-goes]");
      if (link && !(e.ctrlKey || e.metaKey || e.shiftKey)) mark(link.dataset.goes!);
    });
}
