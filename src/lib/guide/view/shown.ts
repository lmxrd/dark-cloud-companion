// Which steps of a guide a view shows, and which of a step's entries: the view filters (hide
// completed, hide post-game, the search, a category chip) hide entries, and a card with nothing
// left to show is not shown at all.
import type { ChapterCategory } from "./dashboard";
import { joinBetweenFloors } from "../main";
import { resolveEntry } from "../refs";
import {
  MAIN_GUIDE_ID,
  substepTickId,
  textTickId,
  type Entry,
  type Guide,
  type Step,
  type Substep,
} from "../types";

export interface StepFilters {
  hideDone: boolean;
  hidePostgame: boolean;
  /** With `hideDone`: leave out floor cards with nothing left to tick but the floor's medals. */
  hideMedalOnly?: boolean;
  showFacts: boolean;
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
  entries: Entry[] = step.entries,
): Entry[] {
  return entries.filter((e) => {
    if (f.category && e.kind === "text") return false;
    if (e.kind === "text") {
      if (f.hideDone && checks[textTickId(guide, step.id, e.id)]) return false;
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

/** A sub-step a view shows, with its checklist entries that survive the filters. */
interface ShownSubstep {
  sub: Substep;
  entries: Entry[];
}

/**
 * The sub-steps that survive the view filters: one with a checklist while any of its entries do;
 * one without, unless it is ticked and finished ones are hidden, or the search doesn't match its
 * title or notes. A category chip shows only sub-steps with matching entries.
 */
export function visibleSubsteps(
  guide: Guide,
  step: Step,
  checks: Record<string, true>,
  f: StepFilters,
): ShownSubstep[] {
  return (step.substeps ?? []).flatMap((sub) => {
    if (sub.entries.length) {
      const entries = visibleEntries(guide, step, checks, f, sub.entries);
      return entries.length ? [{ sub, entries }] : [];
    }
    if (f.category) return [];
    if (f.hideDone && checks[substepTickId(guide, step.id, sub.id)]) return [];
    const text = `${sub.title}\n${sub.notes}`.toLowerCase();
    return !f.needle || text.includes(f.needle) ? [{ sub, entries: [] }] : [];
  });
}

/**
 * Whether a step's card is shown, given its entries that survive the filters: a step whose entries
 * are all hidden is too, unless it has something else to show (a weapon build, notes); a category
 * chip shows matching entries only, never steps without any. With `hideDone` and `hideMedalOnly`
 * a floor card with nothing left to tick but its medals is not shown either.
 */
export function cardShown(
  step: Step,
  visible: Entry[],
  f: StepFilters,
  /** How many of its sub-steps are shown (`visibleSubsteps`). */
  substeps = 0,
): boolean {
  if (substeps > 0) return true;
  if (
    f.hideDone &&
    f.hideMedalOnly &&
    f.category !== "medal" &&
    visible.length > 0 &&
    visible.every((e) => e.kind === "section") &&
    !(step.build || step.buildUp || step.prepare || step.notes || step.blocks?.length)
  )
    return false;
  if (visible.length > 0) return true;
  if (f.category) return false;
  return (
    (step.entries.length === 0 && !step.substeps?.length) ||
    !!(step.build || step.buildUp || step.prepare || step.notes || step.blocks?.length)
  );
}

/**
 * Whether a step is a floor (or boss fight) with nothing left to tick but its medals, whatever
 * "hide completed" says: the dashboard's timeline leaves these out with `hideMedalOnly` alone.
 */
export function onlyMedalsLeft(
  guide: Guide,
  step: Step,
  checks: Record<string, true>,
  f: StepFilters,
): boolean {
  if (
    f.category === "medal" ||
    step.build ||
    step.buildUp ||
    step.prepare ||
    step.notes ||
    step.blocks?.length
  )
    return false;
  const left = { ...f, hideDone: true };
  const visible = visibleEntries(guide, step, checks, left);
  return (
    visible.length > 0 &&
    visible.every((e) => e.kind === "section") &&
    visibleSubsteps(guide, step, checks, left).length === 0
  );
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
    cardShown(
      p.step,
      visibleEntries(guide, p.step, checks, f),
      f,
      visibleSubsteps(guide, p.step, checks, f).length,
    ),
  );
  return guide.id === MAIN_GUIDE_ID ? joinBetweenFloors(shown) : shown;
}
