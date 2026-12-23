/**
 * "Try it on your own text": the scam detection tool's own rules (public/vendor/detectors.js, a verbatim
 * copy from its portfolio-2026 branch) running in the page.
 *
 * Two guards sit outside the copy, against defects in the tool itself, both described in its case study:
 * - some of its regular expressions are global and reused with test(), so a second check could miss what
 *   the first found; every RegExp in the rules is reset before each run;
 * - Chrome's URL parser accepts spaces in a host name where the URL standard rejects them, so text like
 *   "not a url at all" passes as a link; text with spaces is reported as not a valid URL, as the tool
 *   does in other browsers.
 */

import { checkerCopy, type CheckKind } from "./content";

type Issue = { type: string; msg: string };
type Result = { risk: number; level: "high" | "medium" | "low"; issues: Issue[] };
type Kind = CheckKind;
type Rules = Record<Kind, { run(text: string): Result }>;

declare const Detectors: Rules | undefined;

/** The tool's README samples, one per kind (content.ts). */
export const SAMPLES = Object.fromEntries(Object.entries(checkerCopy.kinds).map(([k, v]) => [k, v.sample])) as Record<Kind, string>;

function resetRegExps(value: unknown, seen = new Set<unknown>()) {
  if (!value || typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  if (value instanceof RegExp) {
    value.lastIndex = 0;
    return;
  }
  for (const v of Object.values(value as Record<string, unknown>)) resetRegExps(v, seen);
}

export function check(rules: Rules, kind: Kind, text: string): Result | null {
  const input = text.trim();
  if (!input) return null;
  resetRegExps(rules);
  if (kind === "link" && /\s/.test(input)) {
    return { risk: 100, level: "high", issues: [{ type: "invalid", msg: checkerCopy.invalidUrl }] };
  }
  return rules[kind].run(input);
}

export function mountChecker(root: HTMLElement) {
  const rules = typeof Detectors === "undefined" ? undefined : Detectors;
  const input = root.querySelector<HTMLTextAreaElement>(".try-input")!;
  const result = root.querySelector<HTMLElement>(".try-result")!;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>("[data-kind]")];
  const sampleButton = () => root.querySelector<HTMLButtonElement>("[data-sample]");
  if (!rules) return;
  let kind: Kind = "phishing";

  const empty = () => {
    result.replaceChildren();
    const p = document.createElement("p");
    p.className = "try-empty";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "link-button";
    button.dataset.sample = "";
    button.textContent = checkerCopy.sample;
    p.append(`${checkerCopy.empty} `, button, ".");
    result.append(p);
    sampleButton()!.addEventListener("click", () => {
      input.value = SAMPLES[kind];
      render();
      input.focus();
    });
  };

  const render = () => {
    const r = check(rules, kind, input.value);
    if (!r) return empty();
    const { name, guidance } = checkerCopy.levels[r.level];
    const warnings = r.issues.filter((i) => i.type !== "legit");
    result.innerHTML = "";
    const score = document.createElement("p");
    score.className = "try-score";
    score.innerHTML = `<span class="try-num" data-try-score>${r.risk}</span><span class="try-level ${r.level}">${name}</span>`;
    const guide = document.createElement("p");
    guide.className = "try-empty";
    guide.textContent = guidance;
    const list = document.createElement("ul");
    list.className = "try-issues";
    list.setAttribute("aria-label", warnings.length ? `${warnings.length} ${checkerCopy.warnings}` : checkerCopy.noWarnings);
    (r.issues.length ? r.issues : [{ type: "none", msg: checkerCopy.noIssues }]).forEach((i) => {
      const li = document.createElement("li");
      li.textContent = i.msg;
      if (i.type === "legit") li.className = "legit";
      list.append(li);
    });
    result.append(score, guide, list);
  };

  const select = (tab: HTMLButtonElement, focus: boolean) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
    });
    kind = tab.dataset.kind as Kind;
    input.placeholder = tab.dataset.placeholder ?? "";
    if (focus) tab.focus();
    render();
  };

  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(tab, false));
    tab.addEventListener("keydown", (e) => {
      const step = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
      if (!step) return;
      e.preventDefault();
      select(tabs[(i + step + tabs.length) % tabs.length], true);
    });
  });
  input.addEventListener("input", render);
  input.disabled = false;
  empty();
}
