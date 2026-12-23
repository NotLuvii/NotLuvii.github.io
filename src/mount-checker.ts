import { mountChecker } from "./checker";

/** Mount the scam checker once the tool's rules (vendor/detectors.js, loaded deferred) are in. The
    checker works with or without motion, on both pages. */
export function mountCheckerWhenReady(root: ParentNode = document) {
  const el = root.querySelector<HTMLElement>("[data-checker]");
  if (!el) return;
  const go = () => mountChecker(el);
  if (typeof (window as unknown as { Detectors?: unknown }).Detectors !== "undefined" || document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}
