// Chapters, sections and everything that can be ticked off, in the shapes the dashboard, guides and
// trackers use. Built from the game data exported from drizzle/game.db (`@/lib/game/data`).
import { collectables, core, names, type Reward } from "@/lib/gamedata";
import type { DbKind } from "@/lib/db/routes";
import { tick } from "@/lib/gamedata/checklist/ticks";

export const CHECKLIST_CATEGORIES = [
  "scoop",
  "idea",
  "invention",
  "powerup",
  "recruit",
  "georama",
  "badge",
] as const;
type ChecklistCategory = (typeof CHECKLIST_CATEGORIES)[number];

/**
 * What a card of the walkthrough lists, in the order the cards of one section come: recruits
 * first (Georama goals need them as residents), then Georama goals (photos are often of what was
 * built), photos (scoops and ideas), the inventions they make possible, power-ups and monster
 * badges.
 */
export const ITEM_GROUPS = [
  "recruiting",
  "georama",
  "photos",
  "inventions",
  "powerups",
  "badges",
] as const;
export type ItemGroup = (typeof ITEM_GROUPS)[number];
export const ITEM_GROUP_OF: Record<ChecklistCategory, ItemGroup> = {
  scoop: "photos",
  idea: "photos",
  invention: "inventions",
  georama: "georama",
  powerup: "powerups",
  recruit: "recruiting",
  badge: "badges",
};

/** A recipe ingredient: a photo, by id and name. */
interface RecipePart {
  id: string;
  name: string;
  /** It is a scoop (a photo of something that happens), not an idea. */
  scoop: boolean;
}

/** Something to tick off; `id` is its tick id. */
export interface ChecklistItem {
  id: string;
  /** "1"…"8". */
  chapterId: string;
  category: ChecklistCategory;
  name: string;
  missable: boolean;
  /**
   * Missable only by finishing the story: it stays open until the end of chapter 7 (Tracking hides
   * these among the missables still open unless asked, `hideLateMissables`).
   */
  lostAtEnd?: true;
  /**
   * A missable thing's last chapter, when it stays open past its own: without one it is lost within
   * its own chapter (a boss's scoop, taken during the fight).
   */
  untilChapter?: number;
  /** Only available after the main ending (chapter 8). */
  postgame: boolean;
  /** Ghost scoop (photographed at night). */
  ghost?: boolean;
  /** Section where it is found or becomes available. */
  sectionId?: string;
  recipe?: RecipePart[];
  /** Where exactly, or what it takes. */
  notes?: string[];
  /** Filed under a dungeon floor or boss fight, but only to be had once it is cleared. */
  after?: true;
  /**
   * Already there from this section, but to be left until `sectionId`: taking it earlier loses
   * something. The walkthrough lists it here too, with a warning.
   */
  thereFrom?: string;
  /** The thing's own page in the database: the photo, invention, item, person, part or class. */
  page?: { kind: DbKind; id: string };
  /** The town it is in, when its first note is that town's name. */
  townId?: string;
  /** A recruit: the person, for their page and what recruiting them takes. */
  npcId?: string;
  /** Georama goals that ask for a number of one part (for the shopping list). */
  georamaPart?: { name: string; qty: number };
}

type SectionKind = (typeof core.sections)[number]["type"];
type ClearGoal = NonNullable<(typeof core.sections)[number]["medalClearGoal"]>;

export interface Section {
  id: string;
  /** "1"…"8". */
  chapterId: string;
  title: string;
  kind: SectionKind;
  position: number;
  dungeonId?: string;
  /** A dungeon floor's number in its dungeon, in play order (floors added in later chapters go on). */
  floor?: number;
  /** The seal on the floor ("white-seal", …). */
  restriction?: string;
  hasGeostone: boolean;
  optional: boolean;
  medals?: {
    timeAttackSeconds?: number;
    clearGoal?: ClearGoal;
    fishingCentimeters?: number;
    /** The first-win Spheda prize. */
    spheda?: Reward;
  };
}

export interface Chapter {
  /** "1"…"8"; also the URL segment (`/chapters/3`). */
  id: string;
  number: number;
  title: string;
  /** Chapter 8 opens after the main ending. */
  phase: "main" | "postgame";
  sectionIds: string[];
  /** What is good to know before playing it: glitches, and chances that come once. */
  notes?: string[];
}

const POSTGAME_CHAPTER = 8;

/**
 * A missable thing's last chapter (`untilChapter`), and `lostAtEnd` when that is the story's last.
 */
const lostAtEnd = (x: { missable?: boolean | null; untilChapterNumber?: number | null }) =>
  x.missable && x.untilChapterNumber
    ? {
        untilChapter: x.untilChapterNumber,
        ...(x.untilChapterNumber === POSTGAME_CHAPTER - 1 ? { lostAtEnd: true as const } : {}),
      }
    : {};
const chapterKey = (n: number) => String(n);

// A dungeon floor's number, as the game numbers it.
const floorOf = (s: (typeof core.sections)[number]): number | undefined =>
  s.type === "dungeon" && s.floorNumber ? s.floorNumber : undefined;

export const sections: Section[] = core.sections.map((s) => {
  const floor = floorOf(s);
  const medals: Section["medals"] = {
    ...(s.medalTimeAttackSeconds ? { timeAttackSeconds: s.medalTimeAttackSeconds } : {}),
    ...(s.medalClearGoal ? { clearGoal: s.medalClearGoal } : {}),
    ...(s.medalFishingCentimeters ? { fishingCentimeters: s.medalFishingCentimeters } : {}),
    ...(s.sphedaPrize ? { spheda: s.sphedaPrize } : {}),
  };
  return {
    id: s.id,
    chapterId: chapterKey(s.chapterNumber),
    title: s.title,
    kind: s.type,
    position: s.position,
    ...(s.dungeonId ? { dungeonId: s.dungeonId } : {}),
    ...(floor ? { floor } : {}),
    ...(s.restriction ? { restriction: s.restriction } : {}),
    hasGeostone: !!s.hasGeostone,
    optional: !!s.optional,
    ...(Object.keys(medals).length ? { medals } : {}),
  };
});

export const chapters: Chapter[] = core.chapters.map((c) => ({
  id: chapterKey(c.number),
  number: c.number,
  title: c.title,
  phase: c.number === POSTGAME_CHAPTER ? "postgame" : "main",
  sectionIds: sections.filter((s) => s.chapterId === chapterKey(c.number)).map((s) => s.id),
  ...(c.notes?.length ? { notes: c.notes } : {}),
}));

/** A chapter's title with its number ("3. …"); the post-game's is its title alone. */
export const chapterLabel = (c: Chapter): string =>
  c.phase === "main" ? `${c.number}. ${c.title}` : c.title;

// ---------- checklist ----------

const notesOf = (...parts: (string | string[] | undefined)[]) => {
  const list = parts.flat().filter((p): p is string => !!p);
  return list.length ? { notes: list } : {};
};
const placed = <T extends { sectionId?: string }>(r: T) =>
  r.sectionId ? { sectionId: r.sectionId } : {};

/** The chapter a georama town is built in: that of the dungeon entered from it. */
const townChapter = new Map<string, number>();
for (const d of core.dungeons) {
  const town = d.townId ?? d.id;
  if (!townChapter.has(town)) townChapter.set(town, d.chapterNumber);
}

/** Play order: chapter, then position in the chapter. */
const playOrder = new Map(core.sections.map((s) => [s.id, s.chapterNumber * 1000 + s.position]));
/** Each section's chapter. */
const chapterOf = new Map(core.sections.map((s) => [s.id, s.chapterNumber]));
/** The later of two sections in play order (either may be missing). */
const later = (a?: string | null, b?: string | null) =>
  (a && b ? (playOrder.get(a)! >= playOrder.get(b)! ? a : b) : a || b) || undefined;

/**
 * Where a future area can first be reached: its Time Gate opens when building its town in the
 * present starts (Carpenterion and the Time Gate come together).
 */
const timeGateOpens = new Map(
  core.towns.flatMap((t) => {
    const present = t.presentTownId && core.towns.find((p) => p.id === t.presentTownId);
    return present && present.georamaSectionId ? [[t.id, present.georamaSectionId] as const] : [];
  }),
);

const photoById = new Map(collectables.photos.map((p) => [p.id, p]));

const photoItems: ChecklistItem[] = collectables.photos.map((p) => ({
  id: tick.photo(p.id),
  chapterId: chapterKey(p.chapterNumber),
  category: p.type,
  name: p.name,
  page: { kind: "photo", id: p.id },
  ...(p.townId ? { townId: p.townId } : {}),
  missable: !!p.missable,
  ...lostAtEnd(p),

  postgame: p.chapterNumber === POSTGAME_CHAPTER,
  ...(p.ghost ? { ghost: true } : {}),
  ...placed(p),
  ...notesOf(p.townId && names.towns[p.townId], p.notes),
}));

const inventionItems: ChecklistItem[] = collectables.inventions.map((i) => ({
  id: tick.invention(i.id),
  chapterId: chapterKey(i.chapterNumber),
  category: "invention",
  name: i.name,
  page: { kind: "invention", id: i.id },
  missable: !!i.missable,
  ...lostAtEnd(i),

  postgame: i.chapterNumber === POSTGAME_CHAPTER,
  ...placed(i),
  recipe: (i.recipes[0] ?? []).map((id) => ({
    id,
    name: names.photos[id] ?? id,
    scoop: photoById.get(id)?.type === "scoop",
  })),
}));

const pickupItems: ChecklistItem[] = collectables.pickups.map((p) => {
  // Where it lies or the floor after which it appears, but never before its area can be reached.
  const there = later(p.sectionId ?? p.afterSectionId, p.townId && timeGateOpens.get(p.townId));
  // One to be left for later is ticked where it may be taken.
  const at = p.takeAfterSectionId ?? there;
  return {
    id: tick.pickup(p.id),
    chapterId: chapterKey(
      p.takeAfterSectionId ? chapterOf.get(p.takeAfterSectionId)! : p.chapterNumber,
    ),
    ...(p.takeAfterSectionId && there ? { thereFrom: there } : {}),
    category: "powerup",
    name: (p.quantity > 1 ? `${p.quantity}× ` : "") + names.items[p.itemId],
    page: { kind: "item", id: p.itemId },
    ...(p.townId ? { townId: p.townId } : {}),
    missable: !!p.missable,
    ...lostAtEnd(p),

    postgame: p.chapterNumber === POSTGAME_CHAPTER,
    ...(at ? { sectionId: at } : {}),
    ...notesOf(p.townId && names.towns[p.townId], p.notes),
  };
});

const recruitItems: ChecklistItem[] = collectables.recruits.map((r) => ({
  id: tick.recruit(r.npcId),
  chapterId: chapterKey(r.chapterNumber),
  category: "recruit",
  name: names.npcs[r.npcId],
  npcId: r.npcId,
  page: { kind: "npc", id: r.npcId },
  missable: !!r.missable,
  ...lostAtEnd(r),

  postgame: r.chapterNumber === POSTGAME_CHAPTER,
  ...placed(r),
  ...notesOf(r.location, r.notes),
}));

/** Georama: each goal is ticked, except "task done" goals (they follow from the other ticks); a
 * task without goals (Moon Flower Palace) is ticked itself. */
const georamaItems: ChecklistItem[] = collectables.georamaTasks.flatMap((task) => {
  const chapter = townChapter.get(task.townId) ?? 1;
  // A goal is listed with the story event that fulfils it, or where its requirement is found (the
  // Geostone's floor, the recruit); the rest where building the town starts.
  const start = core.towns.find((t) => t.id === task.townId)?.georamaSectionId;
  const base = {
    chapterId: chapterKey(chapter),
    category: "georama" as const,
    missable: false,
    postgame: chapter === POSTGAME_CHAPTER,
    ...(start ? { sectionId: start } : {}),
  };
  const goals = task.goals.filter((g) => g.type !== "task-completed");
  if (!goals.length)
    return [
      {
        ...base,
        ...(task.foundSectionId ? { sectionId: task.foundSectionId } : {}),
        id: tick.georamaTask(task.id),
        name: task.name,
        notes: [`${task.percent}%`],
      },
    ];
  return goals.map((g) => ({
    ...base,
    id: tick.georamaGoal(g.id),
    name: g.name,
    notes: [task.name],
    // The part it asks for, or else the person.
    ...(g.georamaPartId
      ? { page: { kind: "georamaPart" as const, id: g.georamaPartId } }
      : g.npcId
        ? { page: { kind: "npc" as const, id: g.npcId } }
        : {}),
    ...(g.sectionId || g.foundSectionId ? { sectionId: g.sectionId ?? g.foundSectionId } : {}),
    ...(g.georamaPartId && g.quantity
      ? { georamaPart: { name: names.georamaParts[g.georamaPartId], qty: g.quantity } }
      : {}),
  }));
});

const badgeItems: ChecklistItem[] = collectables.monsterClasses.map((c) => ({
  id: tick.badge(c.id),
  chapterId: chapterKey(c.chapterNumber),
  category: "badge",
  name: c.badgeName,
  page: { kind: "monsterClass", id: c.id },
  missable: !!c.missable,
  ...lostAtEnd(c),

  postgame: c.chapterNumber === POSTGAME_CHAPTER,
  ...placed(c),
  ...notesOf(c.notes),
}));

// Of what is filed under a dungeon floor or boss fight, this is there for the taking during it: a
// scoop of one of its enemies, a photo that can be lost in the dungeon (missable, with no town and no
// Georama task to bring it back) or has no town (it is in the dungeon), and a monster badge (earned
// from an enemy there). The rest comes once the floor is cleared: a town's photo that is lost later
// (one of a future town, gone when chapter 8 starts) is taken in the town.
const floorIds = new Set(sections.filter((s) => s.kind !== "story").map((s) => s.id));
const duringFloor = new Set([
  ...collectables.photos
    .filter(
      (p) =>
        p.enemyId ||
        (p.missable && !p.townId && !p.afterGeoramaTaskId) ||
        p.onlyChance ||
        (p.type === "idea" && !p.townId),
    )
    .map((p) => tick.photo(p.id)),
  ...collectables.monsterClasses.map((c) => tick.badge(c.id)),
]);

export const checklist: ChecklistItem[] = [
  ...photoItems,
  ...inventionItems,
  ...pickupItems,
  ...recruitItems,
  ...georamaItems,
  ...badgeItems,
].map((i) =>
  i.sectionId && floorIds.has(i.sectionId) && !duringFloor.has(i.id) ? { ...i, after: true } : i,
);

export const chapterById = new Map(chapters.map((c) => [c.id, c]));
export const sectionById = new Map(sections.map((s) => [s.id, s]));

export const sectionsOf = (chapterId: string) => sections.filter((s) => s.chapterId === chapterId);
export const itemsOf = (chapterId: string) => checklist.filter((i) => i.chapterId === chapterId);

// ---------- medals ----------

const MEDAL_KINDS = ["time-attack", "clear-goal", "fishing", "spheda"] as const;
type MedalKind = (typeof MEDAL_KINDS)[number];

interface MedalItem {
  id: string;
  sectionId: string;
  kind: MedalKind;
  /** time-attack: "2:45"; fishing: "30 cm"; spheda: the prize; clear-goal: the goal key. */
  value: string;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const rewardName = (r: Reward) => {
  const name =
    (r.itemId && names.items[r.itemId]) ||
    (r.weaponId && names.weapons[r.weaponId]) ||
    (r.ridepodPartId && names.ridepodParts[r.ridepodPartId]) ||
    (r.ridepodCoreId && names.ridepodCores[r.ridepodCoreId]) ||
    "?";
  return r.quantity > 1 ? `${name} ×${r.quantity}` : name;
};

/** A section's medals, derived from its data rather than stored as checklist items. */
export function medalItems(section: Section): MedalItem[] {
  const m = section.medals;
  if (!m) return [];
  const item = (kind: MedalKind, value: string): MedalItem => ({
    id: tick.medal(section.id, kind),
    sectionId: section.id,
    kind,
    value,
  });
  return [
    m.timeAttackSeconds !== undefined && item("time-attack", clock(m.timeAttackSeconds)),
    m.clearGoal && item("clear-goal", m.clearGoal),
    m.fishingCentimeters !== undefined && item("fishing", `${m.fishingCentimeters} cm`),
    m.spheda && item("spheda", rewardName(m.spheda)),
  ].filter((x): x is MedalItem => !!x);
}

export const allMedals = sections.flatMap(medalItems);

/** An invention is buildable once every photo of its recipe is ticked. */
export function inventionReady(item: ChecklistItem, checks: Record<string, true>): boolean {
  return (item.recipe ?? []).every((r) => !!checks[tick.photo(r.id)]);
}
