// The built-in main walkthrough, generated from the game data (no source prose): per chapter the
// items not tied to a section, then each section in play order. A dungeon floor or boss fight is
// a step with its facts, medals and what is there during it, followed by a step for each kind of
// thing that comes once it is cleared; what is done between the floors is a step for each kind of
// thing too (recruits, Georama goals, photos, power-ups, monster badges).
import {
  chapters,
  ITEM_GROUP_OF,
  ITEM_GROUPS,
  itemsOf,
  sectionsOf,
  type ChecklistCategory,
  type ChecklistItem,
  type ItemGroup,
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

function itemEntries(items: ChecklistItem[]): Entry[] {
  return [...items]
    .sort((a, b) => categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category))
    .map((i) => ({ kind: "item" as const, ref: i.id }));
}

/** The items by what they are, in the order their cards come. */
function byGroup(items: ChecklistItem[]): [ItemGroup, ChecklistItem[]][] {
  return ITEM_GROUPS.map(
    (g) =>
      [g, items.filter((i) => ITEM_GROUP_OF[i.category] === g)] as [ItemGroup, ChecklistItem[]],
  ).filter(([, list]) => list.length > 0);
}

export function buildMainWalkthrough(): Guide {
  const steps: Step[] = [];
  for (const chapter of chapters) {
    const items = itemsOf(chapter.id);
    const here = new Set(sectionsOf(chapter.id).map((s) => s.id));
    // Items placed in a section of another chapter (available "after" it) are listed loose.
    const loose = items.filter((i) => !i.sectionId || !here.has(i.sectionId));
    // One card for each kind of thing: the first has the plain id, the others name their kind.
    byGroup(loose).forEach(([group, list], n) =>
      steps.push({
        id: n ? `ch-${chapter.id}-${group}` : `ch-${chapter.id}`,
        title: `${chapter.number}. ${chapter.title}`,
        notes: "",
        chapterId: chapter.id,
        entries: itemEntries(list),
      }),
    );
    for (const section of sectionsOf(chapter.id)) {
      const here = items.filter((i) => i.sectionId === section.id);
      const step = {
        title: section.title,
        notes: "",
        chapterId: chapter.id,
        sectionId: section.id,
      };
      // A dungeon floor or boss fight is a card with its facts, its medals and what is there for
      // the taking during it; what comes once it is cleared follows, a card for each kind.
      if (section.kind !== "story") {
        steps.push({
          ...step,
          id: `sec-${section.id}`,
          entries: [
            { kind: "section" as const, ref: section.id },
            ...itemEntries(here.filter((i) => !i.after)),
          ],
        });
        for (const [group, list] of byGroup(here.filter((i) => i.after)))
          steps.push({
            ...step,
            id: `sec-${section.id}-after-${group}`,
            title: `After ${section.title}`,
            entries: itemEntries(list),
          });
        continue;
      }
      // What is done between the floors is a card for each kind of thing, named by the kind.
      byGroup(here).forEach(([group, list], n) =>
        steps.push({
          ...step,
          id: n ? `sec-${section.id}-${group}` : `sec-${section.id}`,
          entries: itemEntries(list),
        }),
      );
    }
  }
  return { id: MAIN_GUIDE_ID, title: "Main walkthrough", kind: "builtin", steps };
}

export const mainWalkthrough = buildMainWalkthrough();
