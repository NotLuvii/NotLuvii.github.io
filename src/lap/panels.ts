/** A panel that holds still while the camera moves must fit the screen to be read whole. One taller
    than the screen holds still by its bottom edge instead, so its last lines and links stay reachable:
    each panel's sticky offset is min(0, screen height − its height). */
export function fitPanels(root: ParentNode = document) {
  const panels = [...root.querySelectorAll<HTMLElement>(".panel")];
  const fit = () => {
    const h = document.documentElement.clientHeight;
    for (const p of panels) p.style.setProperty("--panel-top", `${Math.min(0, h - p.offsetHeight)}px`);
  };
  fit();
  const ro = new ResizeObserver(fit);
  for (const p of panels) ro.observe(p);
  addEventListener("resize", fit);
}

/** Keeps a focused control in the clear band between the HUD and the bottom of the screen (or the
    phone's map bar). Browsers leave a control alone if any of it shows, even with its edge under the
    HUD or the bar. And a panel pinned by its bottom edge doesn't move while the page scrolls back up, so
    the browser's own scroll to a control near its top (Shift+Tab) can leave that control above the
    screen: that one is brought to where it sits in the page's flow, just under the HUD, where the panel
    is not pinned yet. Runs after the browser has scrolled. */
export function keepFocusInView(doc: Document = document) {
  doc.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement;
    if (!el.closest || el.closest(".hud, .map")) return;
    // Focus going back to what opened a sheet (dialog.ts) stays where the reader left the page.
    if (doc.documentElement.dataset.returning !== undefined) return;
    requestAnimationFrame(() => {
      if (doc.activeElement !== el) return;
      const top = doc.querySelector<HTMLElement>(".hud")?.getBoundingClientRect().bottom ?? 0;
      // On phones the map is a solid bar across the width; elsewhere it sits beside the text.
      const map = doc.querySelector<HTMLElement>(".map")?.getBoundingClientRect();
      const bottom = map && map.left <= 0 ? map.top : innerHeight;
      const r = el.getBoundingClientRect();
      if (r.top >= top && r.bottom <= bottom) return;
      const panel = el.closest<HTMLElement>(".panel");
      if (r.top < top && panel) {
        const pad = parseFloat(getComputedStyle(doc.documentElement).scrollPaddingTop) || top;
        const inPanel = r.top - panel.getBoundingClientRect().top;
        const flowTop = panel.parentElement!.getBoundingClientRect().top + scrollY;
        scrollTo({ top: flowTop + inPanel - pad, behavior: "instant" });
      } else {
        // The page's scroll padding keeps it clear of the HUD and the bar.
        el.scrollIntoView({ block: "nearest", behavior: "instant" });
      }
    });
  });
}
