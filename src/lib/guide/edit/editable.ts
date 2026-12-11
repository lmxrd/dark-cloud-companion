import { cataloguePlan } from "../../plans/builtin";
import { duplicateGuide, startedCopy } from "./ops";
import type { Guide } from "../types";

/**
 * An editable copy of a guide. A built-in plan's copy remembers the plan and version it came from,
 * like a started one, so it too is told when the plan has a newer version.
 */
export function editableCopy(g: Guide, own: Guide[], title?: string): Guide {
  const plan = cataloguePlan(g.id);
  if (!plan) return duplicateGuide(g, title);
  const copy = startedCopy(plan.guide, plan.version, own);
  return title ? { ...copy, title } : copy;
}

/** True when a guide in the editor holds nothing yet: no title, description, build or step content. */
export function isBlankGuide(g: Guide): boolean {
  return (
    !g.title.trim() &&
    !g.description &&
    !g.build &&
    g.steps.every(
      (s) =>
        !s.title.trim() &&
        !s.notes.trim() &&
        !s.entries.length &&
        !s.substeps?.length &&
        !s.build &&
        !s.buildUp,
    )
  );
}
