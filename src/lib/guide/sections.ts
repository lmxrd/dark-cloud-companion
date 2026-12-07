// Where in its chapter each step of a story guide can be done. The solver plans by chapter, and the
// steps the guide passes make after it (work moved into an earlier chapter, side weapons prepared
// ahead of time) start at their chapter's beginning; but much becomes available partway through a
// chapter: Dark Viper can be invented only once Puppet Shingala has been photographed, halfway
// through chapter 4. This moves each step to the section after which what it uses can be had, never
// earlier than it was nor than the step before it, and never out of its chapter.
import { chapters } from "@/lib/data";
import { core } from "@/lib/gamedata";
import { chapterStartIndex, itemFirstIndex, sectionIndex } from "@/lib/planner/sources";
import { recipeIndex } from "@/lib/planner/timeline";
import type { Guide, Step } from "./types";

const chapterNumber = (id: string | undefined) =>
  chapters.find((c) => c.id === id)?.number ?? Number(id ?? 8);

/** Index of the section after which everything a step uses can be had. */
function needIndex(step: Step): number {
  let i = 0;
  for (const r of step.prepare?.recipes ?? []) i = Math.max(i, recipeIndex(r));
  for (const u of step.build?.synths ?? []) {
    // (A side weapon made ahead of time is placed with its prepare step.)
    if (u.kind === "sphere" && u.prepared) continue;
    i = Math.max(i, u.kind === "item" ? itemFirstIndex(u.name) : recipeIndex(u.recipe));
  }
  return i;
}

/**
 * Places a story guide's steps (those whose steps name sections) at the section after which what
 * each uses can be had. Guides without sections are returned as they are.
 */
export function placeOnSections(guide: Guide): Guide {
  if (!guide.steps.some((s) => s.sectionId)) return guide;
  let at = 0;
  let changed = false;
  const steps = guide.steps.map((step) => {
    const chapter = chapterNumber(step.chapterId);
    const start = chapterStartIndex(chapter);
    const end = chapter >= 8 ? core.sections.length - 1 : chapterStartIndex(chapter + 1) - 1;
    const own = step.sectionId !== undefined ? (sectionIndex.get(step.sectionId) ?? start) : start;
    const placed = Math.min(end, Math.max(own, at, needIndex(step)));
    at = Math.max(at, placed);
    // A step without a section stays without one while its chapter's start is right for it.
    if (placed === own) return step;
    changed = true;
    return { ...step, sectionId: core.sections[placed].id };
  });
  return changed ? { ...guide, steps } : guide;
}
