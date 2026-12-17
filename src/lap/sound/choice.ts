/** The visitor's sound choice, kept on the device (spec 5.1): a returning visitor isn't asked again. */
export type Choice = "on" | "off";
export const CHOICE_KEY = "lap-sound";

/** The stored choice, or undefined on a first visit, for a stray value, or where storage is missing or
    blocked (Safari's private browsing, strict settings): never throws. */
export function readChoice(storage: Pick<Storage, "getItem"> | null): Choice | undefined {
  try {
    const v = storage?.getItem(CHOICE_KEY);
    return v === "on" || v === "off" ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Keeps the choice; where storage is missing or blocked, it holds for this visit only. Never throws. */
export function writeChoice(storage: Pick<Storage, "setItem"> | null, c: Choice): void {
  try {
    storage?.setItem(CHOICE_KEY, c);
  } catch {
    /* blocked: the choice lasts the visit */
  }
}
