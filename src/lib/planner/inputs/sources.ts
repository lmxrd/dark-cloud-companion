// The planner's inputs (weapons, synth items, prices), built from the game data exported from
// drizzle/game.db. The shapes are the planner's own (`Weapon`, `SynthItem` in lib/schemas), so the
// verified mechanics and the planner stay as they are.
import type { Sources } from "@/lib/gamedata";
import {
  collectables,
  core,
  items as itemsFile,
  misc,
  names,
  shops as shopsFile,
  weapons as weaponsFile,
} from "@/lib/gamedata/planner";
import { STAT_KEYS } from "@/lib/weapons/stat-keys";
import type { AbilityId, StatKey, Stats, SynthItem, Weapon } from "@/lib/weapons/schemas";
import type { Acquire, SynthUse } from "../types";

const STAT_COLUMNS: Record<StatKey, string> = {
  at: "Attack",
  du: "Durability",
  fl: "Flame",
  ch: "Chill",
  li: "Lightning",
  cy: "Cyclone",
  sm: "Smash",
  ex: "Exorcism",
  be: "Beast",
  sc: "Scale",
};
const statsOf = (row: object, prefix: string): Stats =>
  Object.fromEntries(
    STAT_KEYS.map((k) => [k, (row as Record<string, number>)[`${prefix}${STAT_COLUMNS[k]}`] ?? 0]),
  ) as Stats;
const GUN_TYPES = { normal: "N", "machine-gun": "M", grenade: "G", beam: "B" } as const;

const weaponList: Weapon[] = weaponsFile.weapons.map((w) => ({
  id: w.id,
  name: w.name,
  character: w.character,
  type: w.type,
  ...(w.type === "gun" && w.subType && w.subType in GUN_TYPES
    ? { gunType: GUN_TYPES[w.subType as keyof typeof GUN_TYPES] }
    : {}),
  ...(w.combo ? { combo: w.combo } : {}),
  ...(w.attackVariesByTime ? { attackVariesByTime: true } : {}),
  baseAbs: w.baseAbs,
  tier: w.tier,
  spPerLevel: w.synthPointsPerLevel,
  abilities: w.abilities as AbilityId[],
  buildsUpTo: w.buildsInto,
  // The simulator matches kills by enemy name.
  requiresKills: w.killRequirements.map((e) => names.enemies[e] ?? e),
  baseStats: statsOf(w, "base"),
  baseSp: w.baseSynthPoints,
  maxStats: statsOf(w, "max"),
}));

const startingDurability = new Map(
  weaponsFile.weapons.flatMap((w) =>
    w.startingDurability != null ? [[w.id, w.startingDurability] as const] : [],
  ),
);
/**
 * A weapon's stats as it comes when bought or found, for showing: the planner takes Durability to
 * start at 0 on every weapon, but a weapon comes with some.
 */
export const shownBaseStats = (w: Weapon): Weapon["baseStats"] => ({
  ...w.baseStats,
  du: startingDurability.get(w.id) ?? w.baseStats.du,
});

/** Every weapon, in the planner's shape, plus where kill-requirement enemies first appear. */
export const weaponData = {
  weapons: weaponList,
  /** Enemy name → first chapter it appears in. */
  killEnemies: Object.entries(weaponsFile.killEnemyChapters).map(([id, chapter]) => ({
    name: names.enemies[id] ?? id,
    chapter,
  })),
};
export const weaponById = new Map<string, Weapon>(weaponList.map((w) => [w.id, w]));
export const getWeapon = (id: string): Weapon => {
  const w = weaponById.get(id);
  if (!w) throw new Error(`unknown weapon: ${id}`);
  return w;
};
/** Where a weapon can be had (shops, inventions, dungeons, rewards…), from the game data. */
const weaponSources = (id: string): Sources =>
  weaponsFile.weapons.find((w) => w.id === id)?.sources ?? {};

// ---------- prices ----------

const recruitChapter = new Map(collectables.recruits.map((r) => [r.npcId, r.chapterNumber]));
const shopById = new Map(shopsFile.shops.map((s) => [s.id, s]));
/** The chapter a shop listing can first be bought in: its own, else the shop's, else 1. */
function listingChapter(l: NonNullable<Sources["shops"]>[number]): number {
  const shop = shopById.get(l.shopId);
  return (
    l.fromChapterNumber ??
    shop?.fromChapterNumber ??
    (shop?.afterRecruitNpcId ? recruitChapter.get(shop.afterRecruitNpcId) : undefined) ??
    1
  );
}
const gildaShop = (shopId: string) => (shopById.get(shopId)?.currency ?? "gilda") === "gilda";

interface ShopItem {
  price: number;
  fromChapter: number;
  shops: string[];
  /**
   * The ally whose recruiting ends every sale of it, when each listing ends so (Woody Tailor's Dark
   * and Indestructible Coins: recruiting Donny takes one of each, and the shop stops selling them).
   */
  untilRecruit?: string;
}
/** Cheapest gilda price per item name, the earliest chapter it is sold and where (shop names). */
export const shopItems = new Map<string, ShopItem>();
for (const item of itemsFile.items) {
  const listings = (item.sources.shops ?? []).filter(
    (l) => l.price !== undefined && gildaShop(l.shopId),
  );
  if (!listings.length) continue;
  const ends = new Set(listings.map((l) => l.untilRecruitNpcId));
  const untilRecruit = ends.size === 1 ? [...ends][0] : undefined;
  shopItems.set(item.name, {
    price: Math.min(...listings.map((l) => l.price!)),
    fromChapter: Math.min(...listings.map(listingChapter)),
    shops: [...new Set(listings.map((l) => names.shops[l.shopId]))],
    ...(untilRecruit ? { untilRecruit } : {}),
  });
}

/**
 * The last chapter the planner buys an item sold only until an ally is recruited, when the plan
 * recruits that ally late (`recruitLate`): Woody Tailor's Dark and Indestructible Coins, which the
 * shop guides list as sold in chapters 2 to 4 (Donny is wanted in Veniccio from chapter 4).
 */
export const LATE_RECRUIT_CHAPTER = 4;

/**
 * Whether the planner may buy `s` in `chapter`: sold by then, and, for an item sold only until an
 * ally is recruited, never unless the plan recruits that ally late, and then to
 * `LATE_RECRUIT_CHAPTER` (by default an ally is taken to be recruited as soon as possible).
 */
export function soldIn(
  s: Pick<SynthSource, "fromChapter" | "untilRecruit">,
  chapter: number,
  recruitLate = false,
): boolean {
  if (s.fromChapter === undefined || s.fromChapter > chapter) return false;
  return !s.untilRecruit || (recruitLate && chapter <= LATE_RECRUIT_CHAPTER);
}

export interface SynthSource extends SynthItem {
  /** Gilda per item when sold in a shop; undefined when only found/dropped/invented. */
  price?: number;
  /** Earliest chapter it is sold; undefined when not sold. */
  fromChapter?: number;
  /** Sold only until this ally is recruited (`soldIn`). */
  untilRecruit?: string;
  /** Coins add this ability instead of stats (opposites cancel). */
  ability?: AbilityId;
  /** Clothing: it doesn't stack, so a weapon that takes many would need as many inventory slots. */
  clothing?: true;
}

const CATEGORY_LABELS: Record<string, string> = { gems: "Gems", durable: "Durable" };
const label = (c: string) => CATEGORY_LABELS[c] ?? c[0].toUpperCase() + c.slice(1);

/** Items that add stats when spectrumized and synthesized. */
const statSources: SynthSource[] = itemsFile.items
  .filter((i) => i.synthCategory)
  .map((i) => {
    const gains: SynthItem["gains"] = {};
    for (const k of STAT_KEYS) {
      const v = (i as Record<string, unknown>)[`synth${STAT_COLUMNS[k]}`];
      if (typeof v === "number" && v) gains[k] = v;
    }
    const shop = shopItems.get(i.name);
    return {
      name: i.name,
      category: label(i.synthCategory!),
      gains,
      ...(shop ? { price: shop.price, fromChapter: shop.fromChapter } : {}),
      ...(i.type === "clothing" ? { clothing: true as const } : {}),
    };
  });

/** Coins and the ability each one carries. */
const coinSources: SynthSource[] = itemsFile.items
  .filter((i) => i.type === "coin" && i.abilityId)
  .map((i) => {
    const shop = shopItems.get(i.name);
    return {
      name: i.name,
      category: "Coins",
      gains: {},
      ability: i.abilityId as AbilityId,
      ...(shop ? { price: shop.price, fromChapter: shop.fromChapter } : {}),
      ...(shop?.untilRecruit ? { untilRecruit: shop.untilRecruit } : {}),
    };
  });

export const synthSources: SynthSource[] = [...statSources, ...coinSources];

type ItemAvailability =
  | { kind: "buyable"; price: number; fromChapter: number; shops: string[] }
  | { kind: "found" };

/**
 * Whether a synth item can be bought. Items without a price are found-only (dungeon chests, drops, fishing,
 * inventions). The chapter is the first chapter it can be bought in (the listing's own chapter, else
 * when the shop opens).
 */
export function itemAvailability(name: string): ItemAvailability {
  const shop = shopItems.get(name);
  return shop
    ? { kind: "buyable", price: shop.price, fromChapter: shop.fromChapter, shops: shop.shops }
    : { kind: "found" };
}
export const coinFor = (ability: AbilityId) => coinSources.find((c) => c.ability === ability);

const sectionChapter = new Map(core.sections.map((s) => [s.id, s.chapterNumber]));
/**
 * The earliest chapter an ability's coin can be had: bought, or won as a Spheda prize. Spheda is a
 * slow and unreliable source (a floor to clear, a course that may not be winnable), so the planner
 * only falls back on it when nothing else provides the ability.
 */
export function coinChapter(ability: AbilityId): number | undefined {
  const coin = coinFor(ability);
  if (!coin) return undefined;
  const item = itemsFile.items.find((i) => i.name === coin.name);
  const prizes = (item?.sources.sphedaPrizes ?? [])
    .map((p) => sectionChapter.get(p.sectionId))
    .filter((c): c is number => c !== undefined);
  const shop = coin.fromChapter;
  const spheda = prizes.length ? Math.min(...prizes) : undefined;
  return shop !== undefined && (spheda === undefined || shop <= spheda) ? shop : spheda;
}
export const synthSourceByName = new Map(synthSources.map((s) => [s.name, s]));

/** An ability's coin: an item that brings an ability. */
export const isCoin = (u: SynthUse): boolean =>
  u.kind === "item" && !!synthSourceByName.get(u.name)?.ability;

/**
 * The first chapter an item can be had in: sold, or won at Spheda (coins are often a Spheda prize
 * chapters before a shop sells them, as `coinChapter` counts them).
 */
export function itemFirstChapter(name: string): number {
  // (Invention materials too, which are no synth sources.)
  const shop = shopItems.get(name)?.fromChapter;
  const item = itemsFile.items.find((i) => i.name === name);
  const prizes = (item?.sources.sphedaPrizes ?? [])
    .map((p) => sectionChapter.get(p.sectionId))
    .filter((c): c is number => c !== undefined);
  return Math.min(shop ?? (prizes.length ? 8 : 1), ...prizes);
}

/** Chapter in which a photo (invention ingredient) first becomes available. */
const photoChapter = new Map(collectables.photos.map((p) => [p.id, p.chapterNumber]));

// ---------- when in a chapter ----------
// The planner plans by chapter, but things become available at a point in the story: Dark Viper can
// be invented only once Puppet Shingala has been photographed, halfway through chapter 4. These give
// that point, as the index in play order of the section after which something can be had, for
// placing a plan's steps on the story (`timeline.ts`).

/** Index in play order of every section. */
export const sectionIndex = new Map(core.sections.map((s, i) => [s.id, i]));
const chapterStarts = new Map<number, number>();
core.sections.forEach((s, i) => {
  if (!chapterStarts.has(s.chapterNumber)) chapterStarts.set(s.chapterNumber, i);
});
/** Index of the first section of a chapter (the last section of all for one past the story). */
export const chapterStartIndex = (n: number): number =>
  chapterStarts.get(Math.min(Math.max(n, 1), 8)) ?? core.sections.length - 1;
const sectionAt = (id: string | undefined) => (id === undefined ? undefined : sectionIndex.get(id));
const recruitSection = new Map(collectables.recruits.map((r) => [r.npcId, r.sectionId]));

/** Index of the section after which a shop listing can first be bought (its chapter's start if no section says). */
function listingIndex(l: NonNullable<Sources["shops"]>[number]): number {
  const shop = shopById.get(l.shopId);
  const recruit = l.afterRecruitNpcId ?? shop?.afterRecruitNpcId;
  return Math.max(
    chapterStartIndex(listingChapter(l)),
    sectionAt(l.afterSectionId) ?? sectionAt(shop?.afterSectionId) ?? 0,
    sectionAt(recruit ? recruitSection.get(recruit) : undefined) ?? 0,
  );
}

/** Index of the section after which an item can first be had: sold (for gilda) or won at Spheda. */
export function itemFirstIndex(name: string): number {
  const item = itemsFile.items.find((i) => i.name === name);
  const sold = (item?.sources.shops ?? [])
    .filter((l) => l.price !== undefined && gildaShop(l.shopId))
    .map(listingIndex);
  const prizes = (item?.sources.sphedaPrizes ?? [])
    .map((p) => sectionAt(p.sectionId))
    .filter((i): i is number => i !== undefined);
  // (As `itemFirstChapter`: an item neither sold nor a prize is counted as there from the start.)
  const found = [...sold, ...prizes];
  return Math.max(chapterStartIndex(itemFirstChapter(name)), found.length ? Math.min(...found) : 0);
}

/** Index of the section after which a photo has been taken (its chapter's start if it has none). */
const photoIndex = new Map(
  collectables.photos.map((p) => [
    p.id,
    Math.max(chapterStartIndex(p.chapterNumber), sectionAt(p.sectionId) ?? 0),
  ]),
);

/**
 * Index of the section after which a weapon can be had the way `acquire` says: a shop listing once
 * it is sold, an invention once its idea photos are taken (the recipe available earliest) and its
 * materials sold. Never before the chapter `acquire` names.
 */
export function acquireIndex(weaponId: string, acquire: Acquire): number {
  if (acquire.kind === "have") return 0;
  let at = chapterStartIndex(acquire.chapter);
  if (acquire.kind === "shop") {
    const listings = (weaponSources(weaponId).shops ?? []).filter(
      (l) => l.price !== undefined && names.shops[l.shopId] === acquire.shop,
    );
    if (listings.length) at = Math.max(at, Math.min(...listings.map(listingIndex)));
    return at;
  }
  const inv = collectables.inventions.find((i) => i.weaponId === weaponId);
  if (!inv) return at;
  for (const m of inv.items) at = Math.max(at, itemFirstIndex(names.items[m.itemId]));
  const recipes = inv.recipes.map((r) =>
    Math.max(...r.map((id) => photoIndex.get(id) ?? chapterStartIndex(8))),
  );
  if (recipes.length) at = Math.max(at, Math.min(...recipes));
  return at;
}

/** Cheapest reliable ways to obtain a weapon at +0 (shop or invention). Dungeon/event drops are excluded. */
export function acquisitionOptions(weaponId: string): Acquire[] {
  const out: Acquire[] = [];
  const cheapest = new Map<string, { shop: string; price: number; chapter: number }>();
  for (const l of weaponSources(weaponId).shops ?? []) {
    if (l.price === undefined) continue;
    const shop = names.shops[l.shopId];
    const chapter = listingChapter(l);
    const cur = cheapest.get(shop);
    if (!cur || chapter < cur.chapter) cheapest.set(shop, { shop, price: l.price, chapter });
  }
  for (const v of cheapest.values()) out.push({ kind: "shop", ...v });

  const inv = collectables.inventions.find((i) => i.weaponId === weaponId);
  if (inv) {
    let gilda = 0;
    let chapter = 1;
    for (const m of inv.items) {
      const p = shopItems.get(names.items[m.itemId]);
      gilda += (p?.price ?? 0) * m.quantity;
      chapter = Math.max(chapter, p?.fromChapter ?? 1);
    }
    // With alternative recipes, the one available earliest counts.
    const recipeChapter = Math.min(
      ...inv.recipes.map((r) => Math.max(...r.map((id) => photoChapter.get(id) ?? 8))),
    );
    out.push({ kind: "invent", chapter: Math.max(chapter, recipeChapter), gilda });
  }
  return out;
}

// ---------- support allies ----------

/**
 * The ally whose skill adds +1 SP per level to a weapon type (Cedric, Milane, Gerald), if any.
 * Allies who are only along for a while (Lin, until the lighthouse in chapter 3: her recruit entry
 * has a last chapter) can't be counted on while building a weapon, so their bonus is never assumed.
 */
export const supportAllyByType = new Map<string, { npcId: string; name: string; chapter: number }>(
  misc.npcs.flatMap((npc) => {
    const recruit = collectables.recruits.find((r) => r.npcId === npc.id);
    if (recruit?.untilChapterNumber) return [];
    return npc.skills
      .filter((sk) => sk.weaponType)
      .map((sk) => [
        sk.weaponType!,
        { npcId: npc.id, name: npc.name, chapter: recruit?.chapterNumber ?? 1 },
      ]);
  }),
);

/**
 * SP per level a weapon gets on top of its own with the support allies along (`spBonus` 1): +1 for
 * weapon types an ally boosts (wrenches/hammers, swords, guns), nothing for armbands and clubs.
 */
export const allyBonus = (weapon: { type: string }, spBonus: number) =>
  spBonus && supportAllyByType.has(weapon.type) ? 1 : 0;
