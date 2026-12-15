// A chapter as one line of moments: the steps every switched-on guide has in it, in the order the
// story brings them. The story's cards keep their order; a step of another guide (a weapon plan's
// work, a note of the player's own guide) comes after the moment it is placed at: after a floor's
// card and what comes once it is cleared, before the next floor; a note placed on a section right
// under that section's card.
import { sectionById, sectionsOf, type Section } from "@/lib/gamedata/checklist/data";
import { resolveEntry } from "../refs";
import { MAIN_GUIDE_ID, type Guide, type Step } from "../types";
import { anytimeSteps, carriedSteps, stepsInChapter } from "./dashboard";
import { isStepDone, stepProgress, type Progress } from "./progress";
import { onlyMedalsLeft, shownSteps, type StepFilters } from "./shown";

/** What a line is: a floor or boss fight, what lies between floors, weapon work, or a step of the player's own. */
export type LineKind = "floor" | "boss" | "between" | "work" | "buildUp" | "prepare" | "step";

export interface TimelineLine {
  /** Unique within the timeline: the guide and the step. */
  key: string;
  guide: Guide;
  step: Step;
  /** The step's place in its guide. */
  index: number;
  kind: LineKind;
  /** The section the line is at, if it is at one. */
  section?: Section;
  /** An unfinished step of an earlier chapter: that chapter's number. */
  carriedFrom?: number;
  progress: Progress;
  done: boolean;
}

/** The section a step is at: its own, or the floor whose card it is. */
function sectionOf(step: Step): Section | undefined {
  if (step.sectionId) return sectionById.get(step.sectionId);
  for (const e of step.entries) {
    if (e.kind !== "section") continue;
    const r = resolveEntry(e);
    if (r.kind === "section") return r.section;
  }
  return undefined;
}

function kindOf(guide: Guide, step: Step, section: Section | undefined): LineKind {
  if (step.build) return "work";
  if (step.buildUp) return "buildUp";
  if (step.prepare) return "prepare";
  // A floor's card, or a note placed on the floor (not after it).
  const onFloor = step.entries.some((e) => e.kind === "section") || step.onSection;
  if (section && section.kind !== "story" && onFloor)
    return section.kind === "boss" ? "boss" : "floor";
  return guide.id === MAIN_GUIDE_ID ? "between" : "step";
}

/**
 * Whether a step keeps its line under the filters: not finished, with "hide completed"; not a
 * floor with only its medals left, with "hide floors with only medals" (on the timeline a setting
 * of its own). Hidden before the main walkthrough's cards are joined, so its neighbours join.
 */
function kept(guide: Guide, step: Step, checks: Record<string, true>, f: StepFilters) {
  if (f.hideDone && isStepDone(guide, step, checks)) return false;
  return !(f.hideMedalOnly && onlyMedalsLeft(guide, step, checks, f));
}

/**
 * The lines of a chapter, from the switched-on guides, under the view filters (`shownSteps`; with
 * `hideDone` finished steps are left out). Other guides' unfinished steps of earlier chapters come
 * first, marked with the chapter they are from (not under a category chip, whose counts are this
 * chapter's). `only` keeps one guide's lines.
 */
export function chapterTimeline(
  guides: Guide[],
  chapterId: string,
  checks: Record<string, true>,
  filters: StepFilters,
  only?: string,
): TimelineLine[] {
  const order = new Map(sectionsOf(chapterId).map((s, i) => [s.id, i]));
  const lines: { line: TimelineLine; rank: number[] }[] = [];
  for (const guide of guides) {
    if (only && guide.id !== only) continue;
    const main = guide.id === MAIN_GUIDE_ID;
    const here = stepsInChapter(guide, chapterId).map((p) => ({
      ...p,
      from: undefined as number | undefined,
    }));
    const carried =
      main || filters.category
        ? []
        : carriedSteps(guide, chapterId, (s) => isStepDone(guide, s, checks));
    const placed = [...carried, ...here].filter((p) => kept(guide, p.step, checks, filters));
    for (const { step, index, from } of shownSteps(guide, placed, checks, filters)) {
      const section = sectionOf(step);
      const kind = kindOf(guide, step, section);
      const progress = stepProgress(guide, step, checks);
      const at = section ? order.get(section.id) : undefined;
      // Carried steps first, in their chapters' order; then by the moment the step is at: a note
      // placed before it, a floor's card, a note placed on it, then what comes once it is
      // cleared, then other guides' steps placed after it.
      const rank =
        from !== undefined
          ? [0, from, 0]
          : [
              1,
              at ?? -1,
              step.beforeSection
                ? -1
                : kind === "floor" || kind === "boss"
                  ? 0
                  : step.onSection
                    ? 0.5
                    : main
                      ? 1
                      : 2,
            ];
      lines.push({
        line: {
          key: `${guide.id}:${step.id}`,
          guide,
          step,
          index,
          kind,
          section,
          carriedFrom: from,
          progress,
          done: progress.total > 0 && progress.done === progress.total,
        },
        rank,
      });
    }
  }
  // (A stable sort: lines at one moment keep the guides' order and their steps' order.)
  return lines
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2])
    .map((x) => x.line);
}

/**
 * The steps of the switched-on guides that have no chapter (a step of the player's own guide that
 * can be done at any time), as lines, in the guides' order; under the same filters as a chapter's.
 */
export function anytimeTimeline(
  guides: Guide[],
  checks: Record<string, true>,
  filters: StepFilters,
  only?: string,
): TimelineLine[] {
  return guides
    .filter((g) => !only || g.id === only)
    .flatMap((guide) => {
      const placed = anytimeSteps(guide).filter((p) => kept(guide, p.step, checks, filters));
      return shownSteps(guide, placed, checks, filters).map(({ step, index }) => {
        const section = sectionOf(step);
        const progress = stepProgress(guide, step, checks);
        return {
          key: `${guide.id}:${step.id}`,
          guide,
          step,
          index,
          kind: kindOf(guide, step, section),
          section,
          progress,
          done: progress.total > 0 && progress.done === progress.total,
        };
      });
    });
}
