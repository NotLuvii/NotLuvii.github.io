/* A project opens where it is seen: a press on its name, the car or its screen opens its sheet, as its button does.
   The button is there for the keyboard, for screen readers and for whoever looks for one; this is the shortcut. */

import { openDialog } from "./dialog";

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

export function bindPicks(doc: Document = document): void {
  let down: { x: number; y: number } | undefined;
  doc.addEventListener("pointerdown", (e) => (down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : undefined), { passive: true });
  doc.addEventListener("click", (e) => {
    const from = down;
    down = undefined;
    if (!from || e.defaultPrevented || Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLACK) return;
    const s = doc.getSelection();
    if (s && !s.isCollapsed) return;
    const panel = pickAt(e.target as Element | null, doc);
    const sheet = panel && doc.getElementById(panel.dataset.project!);
    if (sheet instanceof HTMLDialogElement) openDialog(sheet, panel!.querySelector<HTMLElement>(`[data-opens="${sheet.id}"]`));
  });
}
