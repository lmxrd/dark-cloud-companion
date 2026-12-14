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
} from "@/lib/gamedata/checklist/data";
import { MAIN_GUIDE_ID, type Entry, type Guide, type Step } from "./types";

const itemOf = new Map(checklist.map((i) => [i.id, i]));

/**
 * Entries in the order a card lists them: a floor's facts first, then the items by kind (the
 * groups a card shows them in) and by category, those to be left for later last in theirs.
 */
function inCardOrder(entries: Entry[]): Entry[] {
  const rank = (e: Entry): number[] => {
    const item = e.kind === "item" ? itemOf.get(e.ref) : undefined;
    if (!item) return [-1, 0, 0];
    return [
      ITEM_GROUPS.indexOf(ITEM_GROUP_OF[item.category]),
      CHECKLIST_CATEGORIES.indexOf(item.category),
      e.kind === "item" && e.notYet ? 1 : 0,
    ];
  };
  return entries
    .map((entry) => ({ entry, rank: rank(entry) }))
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2])
    .map((x) => x.entry);
}

/** The items as entries; `notYet` are there already but to be left for later. */
const itemEntries = (items: ChecklistItem[], notYet: ChecklistItem[] = []): Entry[] => [
  ...items.map((i) => ({ kind: "item" as const, ref: i.id })),
  ...notYet.map((i) => ({ kind: "item" as const, ref: i.id, notYet: true as const })),
];

/** Things to be left where they are first there, by that section. */
const leftAt = Map.groupBy(
  checklist.filter((i) => i.thereFrom),
  (i) => i.thereFrom!,
);

/** Between the moments a card is named after. */
const MOMENT_SEPARATOR = " · ";
/** A card of more moments than this is named after the first and the last. */
const MOMENTS_NAMED = 3;

/**
 * A card between floors: not a dungeon floor's or boss fight's own card (the one with its facts).
 * Two of them next to each other are shown as one (`joinCards`).
 */
const isBetweenFloors = (step: Step) => !step.entries.some((e) => e.kind === "section");

/**
 * Cards between floors as one card: everything they list, by kind, named after the moments they
 * cover ("After Moon Baron · Fishing Contest"), or after the first and the last when there are
 * many. It keeps the first card's id.
 */
function joinCards(cards: Step[]): Step {
  const [first] = cards;
  if (cards.length === 1) return first;
  const moments = cards.flatMap((c) => (c.title ? c.title.split(MOMENT_SEPARATOR) : []));
  const sectionId = cards.find((c) => c.sectionId)?.sectionId;
  return {
    ...first,
    title:
      moments.length > MOMENTS_NAMED
        ? `${moments[0]} – ${moments.at(-1)}`
        : moments.join(MOMENT_SEPARATOR),
    ...(sectionId ? { sectionId } : {}),
    entries: inCardOrder(cards.flatMap((c) => c.entries)),
  };
}

/** The steps with every run of cards between floors in one chapter joined into one card. */
export function joinBetweenFloors<T extends { step: Step }>(placed: T[]): T[] {
  const runs: T[][] = [];
  for (const p of placed) {
    const last = runs.at(-1)?.[0].step;
    if (
      last &&
      isBetweenFloors(last) &&
      isBetweenFloors(p.step) &&
      last.chapterId === p.step.chapterId
    )
      runs.at(-1)!.push(p);
    else runs.push([p]);
  }
  return runs.map((run) =>
    run.length === 1 ? run[0] : { ...run[0], step: joinCards(run.map((p) => p.step)) },
  );
}

function buildMainWalkthrough(): Guide {
  const cards: { step: Step }[] = [];
  /** Adds a card, unless it is between floors and has nothing to list. */
  const add = (step: Omit<Step, "notes">) => {
    if (step.entries.length) cards.push({ step: { ...step, notes: "" } });
  };
  for (const chapter of chapters) {
    const items = itemsOf(chapter.id);
    const here = new Set(sectionsOf(chapter.id).map((s) => s.id));
    // Items placed in a section of another chapter (available "after" it) are listed loose, on a
    // card named after the chapter unless a point in the story joins it.
    add({
      id: `ch-${chapter.id}`,
      title: "",
      chapterId: chapter.id,
      entries: itemEntries(items.filter((i) => !i.sectionId || !here.has(i.sectionId))),
    });
    for (const section of sectionsOf(chapter.id)) {
      const here = items.filter((i) => i.sectionId === section.id);
      // (A thing that is there but to be left goes with what comes once a floor is cleared.)
      const left = leftAt.get(section.id) ?? [];
      const card = { title: section.title, chapterId: chapter.id, sectionId: section.id };
      if (section.kind === "story") {
        add({ ...card, id: `sec-${section.id}`, entries: itemEntries(here, left) });
        continue;
      }
      // A dungeon floor or boss fight is a card with its facts, its medals and what is there for
      // the taking during it; what comes once it is cleared is on the card after it.
      add({
        ...card,
        id: `sec-${section.id}`,
        entries: [
          { kind: "section" as const, ref: section.id },
          ...itemEntries(here.filter((i) => !i.after)),
        ],
      });
      add({
        ...card,
        id: `sec-${section.id}-after`,
        title: `After ${section.title}`,
        entries: itemEntries(
          here.filter((i) => i.after),
          left,
        ),
      });
    }
  }
  // Everything between two floors is one card.
  const steps = joinBetweenFloors(cards).map(({ step }) => {
    const chapter = chapters.find((c) => c.id === step.chapterId)!;
    return {
      ...step,
      title: step.title || `${chapter.number}. ${chapter.title}`,
      entries: inCardOrder(step.entries),
    };
  });
  return { id: MAIN_GUIDE_ID, title: "Main walkthrough", kind: "builtin", source: "story", steps };
}

export const mainWalkthrough = buildMainWalkthrough();
