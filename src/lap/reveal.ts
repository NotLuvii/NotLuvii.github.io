/* Text that fades up as its chapter arrives. The page's own state is always the finished one: the words
   are there, at full opacity, before, during and after; the fade is a Web Animation laid over it, so a
   reader who never scrolls there, a screen reader, a search engine and a print all get the text as is. */

/** The lap's one easing curve. */
export const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/** Each block's fade: from opacity 0, a 6 px blur and half a rem down, over 700 ms, 60 ms after the last. */
export const REVEAL = { ms: 700, stagger: 60, blur: 6, rise: "0.5rem" };

/** The animations' id, so tests can find the ones still running. */
export const REVEAL_ID = "reveal";

/** The first time a panel comes within 15% of the screen's foot, its blocks (the panel's own children)
    fade up from opacity 0, blur(6px) and 0.5rem down, 60 ms apart, 700 ms each. Nothing under reduced
    motion, or where Web Animations or IntersectionObserver aren't there. */
export function revealPanels(root: ParentNode = document): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (typeof IntersectionObserver === "undefined" || typeof Element.prototype.animate !== "function") return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        [...e.target.children].forEach((block, i) => {
          const a = block.animate(
            [
              { opacity: 0, filter: `blur(${REVEAL.blur}px)`, transform: `translateY(${REVEAL.rise})` },
              { opacity: 1, filter: "blur(0px)", transform: "none" },
            ],
            { duration: REVEAL.ms, delay: i * REVEAL.stagger, easing: EASE, fill: "backwards" }
          );
          a.id = REVEAL_ID;
        });
      }
    },
    // Its top within the screen's upper 85%.
    { rootMargin: "0px 0px -15% 0px", threshold: 0 }
  );
  for (const panel of root.querySelectorAll(".panel")) io.observe(panel);
}
