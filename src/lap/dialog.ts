/* The lap's sheets: native <dialog>s written by the build, opened as modals. While one is open the page
   behind is inert and holds its scroll (html[data-dialog] has overflow: hidden), so the camera holds too. */

const focusable = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>("a[href], button, input, textarea, select, [tabindex]")].filter(
    (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0
  );

/** Wires a sheet once: Escape (the browser's own), [data-close] and a click on the backdrop close it; Tab
    and Shift+Tab go round inside it. */
function wire(dialog: HTMLDialogElement) {
  if (dialog.dataset.wired) return;
  dialog.dataset.wired = "";
  // A press on the dialog itself lands on its padding (inside its box) or on the backdrop (outside it).
  const onBackdrop = (e: MouseEvent) => {
    if (e.target !== dialog) return false;
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  // Where the press began: a drag that starts inside the sheet (selecting its words or a pasted message)
  // and ends on the backdrop still clicks the dialog, and mustn't close it.
  let downOnBackdrop = false;
  dialog.addEventListener("pointerdown", (e) => (downOnBackdrop = onBackdrop(e)));
  dialog.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-close]")) return dialog.close();
    if (downOnBackdrop && onBackdrop(e)) dialog.close();
    downOnBackdrop = false;
  });
  dialog.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const items = focusable(dialog);
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && at <= 0) {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (!e.shiftKey && at === items.length - 1) {
      e.preventDefault();
      items[0].focus();
    }
  });
}

/** Opens a sheet as a modal: focus moves to its heading, the page behind is inert and holds its scroll
    (so the camera holds), Escape, [data-close] and a click on the backdrop close it, and focus returns
    to `opener`. */
export function openDialog(dialog: HTMLDialogElement, opener: HTMLElement | null): void {
  if (dialog.open) return;
  wire(dialog);
  const html = document.documentElement;
  html.dataset.dialog = dialog.id;
  // For what a sheet loads on demand (the checker's code): told before it shows.
  dialog.dispatchEvent(new Event("sheet:open"));
  dialog.showModal();
  dialog.querySelector<HTMLElement>("h2[tabindex='-1']")?.focus();
  dialog.addEventListener(
    "close",
    () => {
      // One opened from another gives way to it.
      const under = document.querySelector("dialog[open]");
      if (under) html.dataset.dialog = under.id;
      else delete html.dataset.dialog;
      // Back to the button that opened it, without moving the page: the focus handler in panels.ts leaves
      // this one alone, so the reader stays where they were.
      html.dataset.returning = "";
      opener?.focus({ preventScroll: true });
      delete html.dataset.returning;
    },
    { once: true }
  );
}

/** Wires every [data-opens="<id>"] button in `root` to the dialog with that id, once. Gives the ids wired. */
export function bindDialogs(root: ParentNode = document): string[] {
  const ids: string[] = [];
  for (const button of root.querySelectorAll<HTMLElement>("[data-opens]")) {
    const dialog = document.getElementById(button.dataset.opens!);
    if (!(dialog instanceof HTMLDialogElement) || button.dataset.bound !== undefined) continue;
    button.dataset.bound = "";
    button.addEventListener("click", () => openDialog(dialog, button));
    ids.push(dialog.id);
  }
  return ids;
}

