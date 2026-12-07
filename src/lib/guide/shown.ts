// Which steps of a guide a view shows, and which of a step's entries: the view filters (hide
// completed, hide post-game, the search, a category chip) hide entries, and a card with nothing
// left to show is not shown at all.
import type { ChapterCategory } from "./dashboard";
import { joinBetweenFloors } from "./main";
import { resolveEntry } from "./refs";
import { MAIN_GUIDE_ID, textTickId, type Entry, type Guide, type Step } from "./types";

export interface StepFilters {
  hideDone: boolean;
  hidePostgame: boolean;
  /** With `hideDone`: leave out floor cards with nothing left to tick but the floor's medals. */
  hideMedalOnly?: boolean;
  showFacts: boolean;
  /** Warn about build steps that use items which can't be bought. */
  buyableOnly: boolean;
  /** Lowercased search text; entries that don't match are hidden. */
  needle: string;
  /** Show only collectables of this category, or only section medals ("medal"). */
  category?: ChapterCategory;
}

/** Entries that survive the view filters (hide done / post-game / search). */
export function visibleEntries(
  guide: Guide,
  step: Step,
  checks: Record<string, true>,
  f: StepFilters,
): Entry[] {
  return step.entries.filter((e) => {
    if (f.category && e.kind === "text") return false;
    if (e.kind === "text") {
      if (f.hideDone && checks[textTickId(guide.id, step.id, e.id)]) return false;
      return !f.needle || e.text.toLowerCase().includes(f.needle);
    }
    const r = resolveEntry(e);
    if (r.kind === "missing") return false;
    if (r.kind === "item") {
      if (f.category && r.item.category !== f.category) return false;
      if (f.hidePostgame && r.item.postgame) return false;
      if (f.hideDone && checks[r.item.id]) return false;
      return !f.needle || r.item.name.toLowerCase().includes(f.needle);
    }
    if (f.category && f.category !== "medal") return false;
    // Section facts: hidden while searching; hide when every medal is done and "hide done" is on.
    if (f.needle) return false;
    return !(f.hideDone && r.medals.length > 0 && r.medals.every((m) => checks[m.id]));
  });
}

/**
 * Whether a step's card is shown, given its entries that survive the filters: a step whose entries
 * are all hidden is too, unless it has something else to show (a weapon build, notes); a category
 * chip shows matching entries only, never steps without any. With `hideDone` and `hideMedalOnly`
 * a floor card with nothing left to tick but its medals is not shown either.
 */
export function cardShown(step: Step, visible: Entry[], f: StepFilters): boolean {
  if (
    f.hideDone &&
    f.hideMedalOnly &&
    f.category !== "medal" &&
    visible.length > 0 &&
    visible.every((e) => e.kind === "section") &&
    !(step.build || step.buildUp || step.prepare || step.notes)
  )
    return false;
  if (visible.length > 0) return true;
  if (f.category) return false;
  return step.entries.length === 0 || !!(step.build || step.buildUp || step.prepare || step.notes);
}

/**
 * The steps a view shows as cards, from the steps it has for them. In the main walkthrough the
 * cards between two floors are one card, and so are those left next to each other when the floor
 * between them is not shown (it is finished and hidden, or has nothing under the chip or the
 * search): nothing shows that anything was between them.
 */
export function shownSteps<T extends { step: Step }>(
  guide: Guide,
  placed: T[],
  checks: Record<string, true>,
  f: StepFilters,
): T[] {
  const shown = placed.filter((p) =>
    cardShown(p.step, visibleEntries(guide, p.step, checks, f), f),
  );
  return guide.id === MAIN_GUIDE_ID ? joinBetweenFloors(shown) : shown;
}
