import { DAMAGE_STAT_KEYS } from "@/lib/game/weapons/stat-keys";
import { synthSources, type SynthSource } from "./sources";

/**
 * The sets of bought items a plan may synth (`docs/planning.md`, "Items"). Story plans use the
 * everyday items; Gilda max every item sold (`all`: of them the best sold by each chapter, the
 * crystals and gems once they are; no clothing, which doesn't stack); the planner page lets the
 * player tick any.
 */
export type ItemSet = "everyday" | "crystals" | "gems" | "all";
export const ITEM_SETS: readonly ItemSet[] = ["everyday", "crystals", "gems", "all"];

/**
 * One +2 item per stat, sold at Conda's Goods (in the dungeons) or in Palm Brinks, and of its twins
 * the one dropped on the most floors (Unknown Bone, not Flour, which nothing drops). Attack has no
 * cheap item: Power Crystal (200 gilda, Star Items in the future of Starlight Temple from chapter 3)
 * drops from many enemies and stacks; its twin, Knight Boots, is clothing and does not (a last
 * weapon that takes 80 of them would need 80 inventory slots).
 */
export const EVERYDAY_ITEMS: readonly string[] = [
  "Gunpowder",
  "Glass Material",
  "Scrap of Metal",
  "Bundle of Hay",
  "Rolling Log",
  "Unknown Bone",
  "Sturdy Cloth",
  "Antidote Drink",
  "Power Crystal",
];

export interface ItemFilter {
  /** Only items sold by this chapter. */
  maxChapter: number;
  /** Default: the everyday items. */
  sets?: readonly ItemSet[];
}

const statGains = (s: SynthSource) => DAMAGE_STAT_KEYS.map((k) => s.gains[k] ?? 0);
const hasStatGain = (s: SynthSource) => statGains(s).some((g) => g > 0);
const inSet = (s: SynthSource, set: ItemSet) =>
  set === "everyday"
    ? EVERYDAY_ITEMS.includes(s.name)
    : set === "crystals"
      ? s.name.endsWith(" Crystal")
      : set === "gems"
        ? s.category === "Gems" && s.price !== undefined
        : s.price !== undefined && !s.clothing;

/**
 * Whether a plan with these item sets may synth this item: one of the sets' items, or an ability's
 * coin (coins are chosen for the abilities, not from the sets). Unknown names are not allowed.
 */
export function inItemSets(name: string, sets: readonly ItemSet[]): boolean {
  const s = synthSources.find((x) => x.name === name);
  if (!s) return false;
  if (s.ability) return true;
  const own = sets.length ? sets : (["everyday"] as const);
  return s.price !== undefined && own.some((set) => inSet(s, set));
}

/**
 * The kinds of synth item a plan is summed up by: the item sets but `all` (an item is summed up
 * by the smaller set it is in, or as other), then coins.
 */
export const ITEM_GROUPS = ["everyday", "crystals", "gems", "other", "coins"] as const;
export type ItemGroup = (typeof ITEM_GROUPS)[number];

/**
 * Which of `ITEM_GROUPS` an item is in. A crystal is a crystal even where it is in the everyday
 * items too (Power Crystal, the everyday item for Attack).
 */
export function itemGroup(name: string): ItemGroup {
  const s = synthSources.find((x) => x.name === name);
  if (!s) return "other";
  if (s.ability) return "coins";
  return (["crystals", "gems", "everyday"] as const).find((set) => inSet(s, set)) ?? "other";
}

/** Items that can be synthed at this point, with dominated ones removed (never worse in any stat, never cheaper). */
export function itemCandidates(filter: ItemFilter): SynthSource[] {
  const sets = filter.sets?.length ? filter.sets : (["everyday"] as const);
  const pool = synthSources.filter(
    (s) =>
      hasStatGain(s) &&
      s.price !== undefined &&
      (s.fromChapter ?? 1) <= filter.maxChapter &&
      sets.some((set) => inSet(s, set)),
  );
  const price = (s: SynthSource) => s.price ?? 0;
  return pool.filter((a, i) => {
    const ga = statGains(a);
    return !pool.some((b, j) => {
      if (i === j) return false;
      const gb = statGains(b);
      // Only an item available as early can replace another (story plans use items by chapter).
      if ((b.fromChapter ?? 1) > (a.fromChapter ?? 1)) return false;
      const geq = gb.every((g, n) => g >= ga[n]);
      const strictlyBetter = gb.some((g, n) => g > ga[n]) || price(b) < price(a);
      return geq && price(b) <= price(a) && (strictlyBetter || j < i);
    });
  });
}
