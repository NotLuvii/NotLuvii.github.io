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
