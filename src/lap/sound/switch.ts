import type { Tier } from "../tier";
import { readChoice, writeChoice, type Choice } from "./choice";

/** What the sound is doing, for the debug object (`__lap.sound`). */
export type SoundDebug = {
  choice: Choice | "unset";
  state: "none" | "loading" | "running" | "suspended" | "failed";
  /** AudioContexts made this visit (one at most), and sets of music built in them (one at most). */
  contexts: number;
  pads: number;
  /** The music's filter cutoff as playing (Hz), and its chord (MIDI notes). */
  cutoff: number;
  chord: number[];
  /** Moments sounded this visit, by name. */
  cues: Record<string, number>;
  /** The master bus: RMS and peak of the last read, the largest peak since sound began. */
  level: number;
  peak: number;
  peakMax: number;
  /** One-shot sounds still playing. */
  voices: number;
};

export type SoundSwitch = {
  /** Called every frame with where the lap is: hides the card once the visitor leaves the grid. */
  update(s: { t: number; velocity: number; chapter: number }): void;
  readonly debug: SoundDebug;
};

const storage = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** The header's sound toggle and the grid's card asking whether to start with sound (spec 5.1). Sound is
    off until the visitor turns it on; their choice is kept on the device. */
export function mountSound(doc: Document, _opts: { tier: Tier; load: () => Promise<unknown> }): SoundSwitch {
  const debug: SoundDebug = { choice: "unset", state: "none", contexts: 0, pads: 0, cutoff: 0, chord: [], cues: {}, level: 0, peak: 0, peakMax: 0, voices: 0 };
  const toggle = doc.querySelector<HTMLButtonElement>("[data-sound]");
  const card = doc.querySelector<HTMLElement>("[data-entry]");
  const store = storage();
  const set = (on: boolean) => {
    toggle?.setAttribute("aria-pressed", String(on));
  };
  let asking = false;
  const hideCard = () => {
    if (!card || !asking) return;
    asking = false;
    card.dataset.leaving = "";
    // The fade is the site's one easing curve; then the card leaves the tab order.
    setTimeout(() => {
      card.hidden = true;
      delete card.dataset.leaving;
    }, 300);
  };
  const choose = (c: Choice) => {
    debug.choice = c;
    writeChoice(store, c);
    set(c === "on");
    hideCard();
  };

  const stored = readChoice(store);
  if (stored) {
    debug.choice = stored;
    set(stored === "on");
  } else if (card) {
    asking = true;
    card.hidden = false;
  }
  card?.addEventListener("click", (e) => {
    const c = (e.target as Element).closest<HTMLElement>("[data-enter]")?.dataset.enter;
    if (c === "on" || c === "off") choose(c);
  });
  toggle?.addEventListener("click", () => choose(toggle.getAttribute("aria-pressed") === "true" ? "off" : "on"));

  return {
    update({ chapter }) {
      // Past the grid without choosing: the card goes, unremembered, and the next visit asks again.
      if (asking && chapter >= 1) hideCard();
    },
    debug,
  };
}
