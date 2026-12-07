import { STAT_KEYS } from "@/lib/schemas";
import { synthSources, type SynthSource } from "./sources";

/**
 * Which bought items may be synthed: `cheap` = the everyday items worth +2 to a stat (as the weapon
 * guide's recipes use) and Power Crystals for Attack, `crystals` = those plus the other crystals
 * (+3), `all` = anything sold, gems included.
 */
export type ItemPool = "cheap" | "crystals" | "all";
/** The everyday +2 items: Conda's Goods (Scrap of Metal, the 20-gilda goods) and Antidote Drink for Scale, as in the weapon guide. */
const CHEAP_PRICE = 40;
/**
 * The one everyday item for Attack (+2, 200 gilda, Star Items from chapter 3). No cheaper item gives
 * Attack, and without one a plan's Attack can only come from more side weapons, levelled for the
 * quarter of their Attack a sphere passes on (Island King: about eight more, most with nothing else
 * left to carry). Knight Boots are its twin (the same Attack and price, Mina's Apparel from chapter
 * 3), but clothing does not stack: a last weapon that takes 80 of them needs 80 inventory slots.
 */
const ATTACK_ITEM = "Power Crystal";

export interface ItemFilter {
  /** Only items sold by this chapter (shop-sold items only unless `allowFound`). */
  maxChapter: number;
  /** Also allow items that are never sold (dungeon drops etc.). Treated as free. */
  allowFound?: boolean;
  /** Default `all`. */
  pool?: ItemPool;
}

const statGains = (s: SynthSource) => STAT_KEYS.map((k) => s.gains[k] ?? 0);
const hasStatGain = (s: SynthSource) => statGains(s).some((g) => g > 0);
const inPool = (s: SynthSource, pool: ItemPool) =>
  pool === "all" ||
  (Math.max(...statGains(s)) <= 2 && (s.price ?? 0) <= CHEAP_PRICE) ||
  s.name === ATTACK_ITEM ||
  (pool === "crystals" && s.name.endsWith("Crystal"));

/** Items that can be synthed at this point, with dominated ones removed (never worse in any stat, never cheaper). */
export function itemCandidates(filter: ItemFilter): SynthSource[] {
  const kind = filter.pool ?? "all";
  const pool = synthSources.filter((s) => {
    if (!hasStatGain(s)) return false;
    if (!inPool(s, kind)) return false;
    if (s.price !== undefined) return (s.fromChapter ?? 1) <= filter.maxChapter;
    return !!filter.allowFound && !/^(Moon|Sun) Stone$/.test(s.name);
  });
  const price = (s: SynthSource) => s.price ?? 0;
  return pool.filter((a, i) => {
    const ga = statGains(a);
    return !pool.some((b, j) => {
      if (i === j) return false;
      const gb = statGains(b);
      // Only an item available as early can replace another (story plans use items by chapter).
      if ((b.fromChapter ?? 1) > (a.fromChapter ?? 1)) return false;
      const geq = gb.every((g, n) => g >= ga[n]);
      const strictlyBetter =
        gb.some((g, n) => g > ga[n]) ||
        price(b) < price(a) ||
        // An item that stacks beats its twin that doesn't (Power Crystal, Knight Boots).
        (a.stacks === false && b.stacks !== false);
      // Of twins (the same in every way) the first stays: the solver can't tell them apart.
      const twin = a.stacks === b.stacks;
      return geq && price(b) <= price(a) && (strictlyBetter || (twin && j < i));
    });
  });
}
