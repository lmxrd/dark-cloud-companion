// The built-in main walkthrough, generated from the game data (no source prose): per chapter the
// items not tied to a section, then each section in play order. A dungeon floor or boss fight is
// a step with its facts, medals and what is there during it, followed by a step with what comes
// once it is cleared; what is done between the floors is a step too. A step lists its items by
// kind (recruits, Georama goals, photos, power-ups, monster badges), which the card shows as
// groups.
import {
  chapters,
  ITEM_GROUP_OF,
  ITEM_GROUPS,
  itemsOf,
  sectionsOf,
  type ChecklistCategory,
  type ChecklistItem,
} from "@/lib/data";
import { MAIN_GUIDE_ID, type Entry, type Guide, type Step } from "./types";

export { MAIN_GUIDE_ID };

const categoryOrder: ChecklistCategory[] = [
  "scoop",
  "idea",
  "invention",
  "powerup",
  "recruit",
  "georama",
  "badge",
];

/** The items as entries, by kind (the groups a card shows them in) and then by category. */
function itemEntries(items: ChecklistItem[]): Entry[] {
  const group = (i: ChecklistItem) => ITEM_GROUPS.indexOf(ITEM_GROUP_OF[i.category]);
  return [...items]
    .sort(
      (a, b) =>
        group(a) - group(b) ||
        categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category),
    )
    .map((i) => ({ kind: "item" as const, ref: i.id }));
}

export function buildMainWalkthrough(): Guide {
  const steps: Step[] = [];
  for (const chapter of chapters) {
    const items = itemsOf(chapter.id);
    const here = new Set(sectionsOf(chapter.id).map((s) => s.id));
    // Items placed in a section of another chapter (available "after" it) are listed loose.
    const loose = items.filter((i) => !i.sectionId || !here.has(i.sectionId));
    if (loose.length)
      steps.push({
        id: `ch-${chapter.id}`,
        title: `${chapter.number}. ${chapter.title}`,
        notes: "",
        chapterId: chapter.id,
        entries: itemEntries(loose),
      });
    for (const section of sectionsOf(chapter.id)) {
      const here = items.filter((i) => i.sectionId === section.id);
      const step = {
        title: section.title,
        notes: "",
        chapterId: chapter.id,
        sectionId: section.id,
      };
      // A dungeon floor or boss fight is a card with its facts, its medals and what is there for
      // the taking during it; what comes once it is cleared is the card after it.
      if (section.kind !== "story") {
        const after = here.filter((i) => i.after);
        steps.push({
          ...step,
          id: `sec-${section.id}`,
          entries: [
            { kind: "section" as const, ref: section.id },
            ...itemEntries(here.filter((i) => !i.after)),
          ],
        });
        if (after.length)
          steps.push({
            ...step,
            id: `sec-${section.id}-after`,
            title: `After ${section.title}`,
            entries: itemEntries(after),
          });
        continue;
      }
      // What is done between the floors is one card, grouped by kind inside.
      if (here.length) steps.push({ ...step, id: `sec-${section.id}`, entries: itemEntries(here) });
    }
  }
  return { id: MAIN_GUIDE_ID, title: "Main walkthrough", kind: "builtin", steps };
}

export const mainWalkthrough = buildMainWalkthrough();
