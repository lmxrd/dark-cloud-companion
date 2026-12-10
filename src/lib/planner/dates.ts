// The forward pass's first part for the CLI's planner: the earliest chapter each building block can
// be had. A weapon: bought, invented, or built up from one had earlier, counting only the kills
// (`weaponDates`: the earliest it could be, whatever the stats cost). A sphere: a side weapon made
// ready with real costs, and the first chapter the story pays for it (`sphereDates`: the dates the
// planner goes by). An everyday item: when a shop first sells it. Coins are in needs.ts.
import { STAT_KEYS, type AbilityId, type StatKey } from "@/lib/schemas";
import { EVERYDAY_ITEMS, inItemSets, type ItemSet } from "@/lib/planner/candidates";
import {
  acquisitionOptions,
  getWeapon,
  shopItems,
  synthSourceByName,
  synthSources,
  weaponData,
} from "@/lib/planner/sources";
import { storyTotals } from "@/lib/planner/story";
import { progressionTemplates } from "@/lib/planner/templates";
import { enemyChapter } from "@/lib/planner/timeline";
import { acquireChapter, acquireGilda } from "@/lib/planner/types";

/** The chapter a weapon's build-up can happen in: when its last kill-requirement enemy appears. */
export const killChapter = (weaponId: string): number =>
  Math.max(1, ...getWeapon(weaponId).requiresKills.map((e) => enemyChapter.get(e) ?? 8));

/** How a weapon is first had: bought or invented (for so much gilda), or built up from another. */
export type WeaponWay =
  | { kind: "shop" | "invent"; gilda: number }
  | { kind: "buildUp"; from: string };

export interface WeaponDate {
  chapter: number;
  way: WeaponWay;
}

/** Bought or invented, the first chapter and the cheapest way then. */
function firstAcquire(weaponId: string): WeaponDate | undefined {
  const best = acquisitionOptions(weaponId).sort(
    (a, b) => acquireChapter(a) - acquireChapter(b) || acquireGilda(a) - acquireGilda(b),
  )[0];
  if (!best || best.kind === "have") return undefined;
  return { chapter: acquireChapter(best), way: { kind: best.kind, gilda: acquireGilda(best) } };
}

let cache: Map<string, WeaponDate> | undefined;

/**
 * The earliest chapter every weapon can be had: bought or invented, or built up from a weapon had
 * earlier once the build-up's kills are met. On a tie, buying beats building up (it needs no work).
 * Weapons that can only be found or won are missing unless a build-up reaches them.
 */
export function weaponDates(): ReadonlyMap<string, WeaponDate> {
  if (cache) return cache;
  const dates = new Map<string, WeaponDate>();
  for (const w of weaponData.weapons) {
    const d = firstAcquire(w.id);
    if (d) dates.set(w.id, d);
  }
  // Relax along the build-ups until nothing gets earlier (a build-up never goes to a lower tier,
  // so this ends).
  for (let changed = true; changed;) {
    changed = false;
    for (const w of weaponData.weapons) {
      const from = dates.get(w.id);
      if (!from) continue;
      for (const to of w.buildsUpTo) {
        const chapter = Math.max(from.chapter, killChapter(to));
        const cur = dates.get(to);
        if (!cur || chapter < cur.chapter) {
          dates.set(to, { chapter, way: { kind: "buildUp", from: w.id } });
          changed = true;
        }
      }
    }
  }
  cache = dates;
  return dates;
}

/** The weapons built up through to reach `weaponId` the earliest way, first one first. */
export function wayTo(weaponId: string): string[] {
  const path = [weaponId];
  for (let d = weaponDates().get(weaponId); d?.way.kind === "buildUp";) {
    path.unshift(d.way.from);
    d = weaponDates().get(d.way.from);
  }
  return path;
}

/** An everyday item: what it adds, its price and the first chapter a shop sells it. */
export interface ItemDate {
  name: string;
  gains: Partial<Record<StatKey, number>>;
  price: number;
  chapter: number;
}

/** The everyday items (`EVERYDAY_ITEMS`), earliest first. */
export function everydayItemDates(): ItemDate[] {
  return itemDates(["everyday"]);
}

/** The bought items of `sets` that add stats, earliest first, then cheapest. */
export function itemDates(sets: readonly ItemSet[]): ItemDate[] {
  const names = sets.every((s) => s === "everyday")
    ? EVERYDAY_ITEMS
    : synthSources.filter((s) => !s.ability && inItemSets(s.name, sets)).map((s) => s.name);
  return [...new Set(names)]
    .flatMap((name) => {
      const shop = shopItems.get(name);
      const source = synthSourceByName.get(name);
      if (!shop || !source) return [];
      const gains = Object.fromEntries(
        STAT_KEYS.filter((k) => source.gains[k]).map((k) => [k, source.gains[k]!]),
      );
      if (!Object.keys(gains).length) return [];
      return [{ name, gains, price: shop.price, chapter: shop.fromChapter }];
    })
    .sort((a, b) => a.chapter - b.chapter || a.price - b.price);
}

/** A side weapon made ready as a sphere: when the plan can first afford it, and what it costs. */
export interface SphereDate {
  templateId: string;
  weaponId: string;
  /** The weapons it is built up through, the bought one first. */
  chain: string[];
  /** Level it is spectrumized at. */
  level: number;
  abs: number;
  gilda: number;
  abilities: AbilityId[];
  /** When its parts can be had and its build-ups' kills are met. */
  made: number;
  /**
   * The first chapter from `made` by which the story has paid its ABS and gilda (it alone: what
   * else the plan spends by then is the step builder's concern); undefined: never by chapter 8.
   */
  affordable?: number;
}

/**
 * Every side weapon the planner's templates can make into a sphere (bought or built up through at
 * most two build-ups, levelled to 5, 7, 10 or 14 and filled with everyday items), with the chapter
 * it can be made and the chapter the story first pays for it. Battle Wrench itself is left out: the
 * smallest sphere is True Battle Wrench, Battle Wrench +3 built up to +5.
 */
export async function sphereDates(spBonus: number): Promise<SphereDate[]> {
  const templates = await progressionTemplates({
    maxChapter: 8,
    spBonus,
    sets: ["everyday"],
    maxAuxBuildUps: 2,
  });
  return templates
    .filter((t) => t.weaponId !== "battle-wrench")
    .map((t) => {
      const chain = [...new Set(t.recipe.stages.map((s) => s.weaponId))];
      const made = Math.max(t.chapter, ...chain.slice(1).map(killChapter));
      let affordable: number | undefined;
      for (let c = made; c <= 8 && affordable === undefined; c++)
        if (t.abs <= storyTotals.abs[c] && t.gilda <= storyTotals.gilda[c]) affordable = c;
      return {
        templateId: t.id,
        weaponId: t.weaponId,
        chain,
        level: t.level,
        abs: t.abs,
        gilda: t.gilda,
        abilities: t.abilities ?? [],
        made,
        ...(affordable !== undefined ? { affordable } : {}),
      };
    })
    .sort(
      (a, b) => (a.affordable ?? 99) - (b.affordable ?? 99) || a.abs - b.abs || a.gilda - b.gilda,
    );
}

/** The first sphere (affordable earliest, then least ABS) that `wanted` accepts. */
export const firstSphere = (spheres: SphereDate[], wanted: (s: SphereDate) => boolean) =>
  spheres.find((s) => s.affordable !== undefined && wanted(s));
