// The built-in main walkthrough, generated from the game data (no source prose): per chapter the
// items not tied to a section, then each section in play order. A dungeon floor or boss fight is
// a card with its facts, medals and what is there during it. Everything between two floors is one
// card: what comes once the floor before is cleared and what is done at each point in the story
// up to the next floor. A card lists its items by kind (recruits, Georama goals, photos,
// inventions, power-ups, monster badges), which the card shows as groups.
import {
  CHECKLIST_CATEGORIES,
  chapters,
  checklist,
  ITEM_GROUP_OF,
  ITEM_GROUPS,
  itemsOf,
  sectionsOf,
  type ChecklistItem,
} from "@/lib/data";
import { MAIN_GUIDE_ID, type Entry, type Guide, type Step } from "./types";

/**
 * The items as entries, by kind (the groups a card shows them in) and then by category; `notYet`
 * are there already but to be left for later.
 */
function itemEntries(items: ChecklistItem[], notYet: ChecklistItem[] = []): Entry[] {
  const group = (i: ChecklistItem) => ITEM_GROUPS.indexOf(ITEM_GROUP_OF[i.category]);
  const early = new Set(notYet);
  return [...items, ...notYet]
    .sort(
      (a, b) =>
        group(a) - group(b) ||
        CHECKLIST_CATEGORIES.indexOf(a.category) - CHECKLIST_CATEGORIES.indexOf(b.category),
    )
    .map((i) => ({ kind: "item" as const, ref: i.id, ...(early.has(i) ? { notYet: true } : {}) }));
}

/** Things to be left where they are first there, by that section. */
const leftAt = Map.groupBy(
  checklist.filter((i) => i.thereFrom),
  (i) => i.thereFrom!,
);

/** A card while the walkthrough is put together; its items become entries at the end. */
interface Card {
  id: string;
  chapterId: string;
  sectionId?: string;
  /** The moments it covers: a floor, "After <floor>", points in the story. */
  titles: string[];
  /** A floor's own card: its facts come first, and no other card joins it. */
  floor?: string;
  items: ChecklistItem[];
  /** There already, but to be left for later. */
  notYet: ChecklistItem[];
}

/** Between the moments a card is named after. */
const TITLE_SEPARATOR = " · ";

function buildMainWalkthrough(): Guide {
  const cards: Card[] = [];
  /**
   * Adds a card, unless it is between floors and has nothing to list; one between floors joins the
   * card before it when that is between floors too (in the same chapter).
   */
  const add = (card: Card) => {
    if (!card.floor && !card.items.length && !card.notYet.length) return;
    const last = cards.at(-1);
    if (!last || last.floor || card.floor || last.chapterId !== card.chapterId) {
      cards.push(card);
      return;
    }
    last.sectionId ??= card.sectionId;
    last.titles.push(...card.titles);
    last.items.push(...card.items);
    last.notYet.push(...card.notYet);
  };
  for (const chapter of chapters) {
    const items = itemsOf(chapter.id);
    const here = new Set(sectionsOf(chapter.id).map((s) => s.id));
    // Items placed in a section of another chapter (available "after" it) are listed loose, on a
    // card named after the chapter unless a point in the story joins it.
    add({
      id: `ch-${chapter.id}`,
      chapterId: chapter.id,
      titles: [],
      items: items.filter((i) => !i.sectionId || !here.has(i.sectionId)),
      notYet: [],
    });
    for (const section of sectionsOf(chapter.id)) {
      const here = items.filter((i) => i.sectionId === section.id);
      // (A thing that is there but to be left goes with what comes once a floor is cleared.)
      const left = leftAt.get(section.id) ?? [];
      const card = { chapterId: chapter.id, sectionId: section.id };
      if (section.kind === "story") {
        add({
          ...card,
          id: `sec-${section.id}`,
          titles: [section.title],
          items: here,
          notYet: left,
        });
        continue;
      }
      // A dungeon floor or boss fight is a card with its facts, its medals and what is there for
      // the taking during it; what comes once it is cleared is on the card after it.
      add({
        ...card,
        id: `sec-${section.id}`,
        titles: [section.title],
        floor: section.id,
        items: here.filter((i) => !i.after),
        notYet: [],
      });
      add({
        ...card,
        id: `sec-${section.id}-after`,
        titles: [`After ${section.title}`],
        items: here.filter((i) => i.after),
        notYet: left,
      });
    }
  }
  const steps: Step[] = cards.map((c) => {
    const chapter = chapters.find((ch) => ch.id === c.chapterId)!;
    return {
      id: c.id,
      title: c.titles.join(TITLE_SEPARATOR) || `${chapter.number}. ${chapter.title}`,
      notes: "",
      chapterId: c.chapterId,
      ...(c.sectionId ? { sectionId: c.sectionId } : {}),
      entries: [
        ...(c.floor ? [{ kind: "section" as const, ref: c.floor }] : []),
        ...itemEntries(c.items, c.notYet),
      ],
    };
  });
  return { id: MAIN_GUIDE_ID, title: "Main walkthrough", kind: "builtin", steps };
}

export const mainWalkthrough = buildMainWalkthrough();
