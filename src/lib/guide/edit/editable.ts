import { duplicateGuide, freeTitle } from "./ops";
import type { Guide } from "../types";

/** An editable copy of a guide or plan (a built-in plan's under its own title, as when started). */
export function editableCopy(g: Guide, own: Guide[], title?: string): Guide {
  if (g.kind !== "builtin") return duplicateGuide(g, title);
  return duplicateGuide(
    g,
    title ??
      freeTitle(
        g.title,
        own.map((x) => x.title),
      ),
  );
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
