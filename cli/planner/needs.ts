// The backward pass of the CLI's planner: what a plan on a fixed route needs, from the finished
// weapon back to the first one, before anything is chosen. For each weapon: the chapter it can be
// held from (a build-up that needs kills waits for them), the stats it must reach to build up into
// the next one, the most it can hold, and so the least it must be given and the room above that.
// For each wanted ability: the weapons on the route that bring it or cancel it, where a sphere for
// it can go (after the last weapon that brings its opposite), the side weapons that carry it and
// when they can first be had, and its coin.
import { addAbilities, buildUpRequirements, OPPOSITES } from "@/lib/weapons/mechanics";
import { STAT_KEYS, type AbilityId, type Stats } from "@/lib/schemas";
import {
  acquisitionOptions,
  coinChapter,
  coinFor,
  getWeapon,
  weaponData,
} from "@/lib/planner/sources";
import { enemyChapter } from "@/lib/planner/timeline";
import { acquireChapter, acquireGilda } from "@/lib/planner/types";

/** One weapon of the route, as the backward pass sees it. */
export interface WeaponNeeds {
  weaponId: string;
  /** The earliest chapter it can be held: its kills met (the first weapon: when it can be had). */
  from: number;
  /** The enemies its build-up needs (none for the first weapon). */
  kills: string[];
  /** What it holds when built up into with exactly the requirement met: its base stats. */
  arrives: Stats;
  /** What it must reach to build up into the next weapon; for the last, the target. */
  leaves: Stats;
  /** The most it can hold. */
  max: Stats;
  /** The least it must be given: `leaves` − `arrives` (never below 0). */
  least: Stats;
  /** The room above the requirement: `max` − `leaves`. */
  room: Stats;
  /** Abilities it brings (merged in when built up into). */
  abilities: AbilityId[];
}

/** A side weapon whose sphere carries an ability, and how early it can be had. */
export interface AbilityCarrier {
  weaponId: string;
  /** The first chapter it can be bought or invented (undefined: only by building up or found). */
  chapter?: number;
  gilda?: number;
}

/** One wanted ability, as the backward pass sees it. */
export interface AbilityNeeds {
  ability: AbilityId;
  /** The route weapon from which on it is carried without a sphere (undefined: never). */
  broughtBy?: string;
  /** Route weapons that bring its opposite: a sphere before the last of them is cancelled. */
  cancelledBy: string[];
  /** The first route weapon a sphere for it may go on (undefined: none needed). */
  sphereFrom?: string;
  /** Side weapons carrying it, earliest first. */
  carriers: AbilityCarrier[];
  /** Its coin: when a shop sells it (and for how much), and when Spheda gives it if earlier. */
  coin?: { name: string; shop?: { chapter: number; price: number }; spheda?: number };
}

export interface Needs {
  route: string[];
  /** The target: the last weapon maxed (or exactly the given stats). */
  target: Stats;
  weapons: WeaponNeeds[];
  abilities: AbilityNeeds[];
  /** Stat points the route needs in all, at least: the sum of every weapon's `least`. */
  leastTotal: number;
}

const sum = (s: Stats) => STAT_KEYS.reduce((n, k) => n + s[k], 0);
const each = (f: (k: (typeof STAT_KEYS)[number]) => number) =>
  Object.fromEntries(STAT_KEYS.map((k) => [k, f(k)])) as Stats;

/** The chapter a weapon's build-up can happen in: when its last kill-requirement enemy appears. */
export const killChapter = (weaponId: string): number =>
  Math.max(1, ...getWeapon(weaponId).requiresKills.map((e) => enemyChapter.get(e) ?? 8));

/** The first chapter a weapon can be bought or invented, with its price then. */
function firstAcquire(weaponId: string): { chapter: number; gilda: number } | undefined {
  const best = acquisitionOptions(weaponId).sort(
    (a, b) => acquireChapter(a) - acquireChapter(b) || acquireGilda(a) - acquireGilda(b),
  )[0];
  return best && { chapter: acquireChapter(best), gilda: acquireGilda(best) };
}

/** A coin's sources: the shop, and Spheda where it gives the coin before any shop sells it. */
function coinNeeds(ability: AbilityId, coin: NonNullable<ReturnType<typeof coinFor>>) {
  const first = coinChapter(ability);
  const shop =
    coin.fromChapter !== undefined && coin.price !== undefined
      ? { chapter: coin.fromChapter, price: coin.price }
      : undefined;
  const spheda = first !== undefined && (!shop || first < shop.chapter) ? first : undefined;
  return {
    name: coin.name,
    ...(shop ? { shop } : {}),
    ...(spheda !== undefined ? { spheda } : {}),
  };
}

/**
 * What `route` needs to end with `target` on its last weapon (default: maxed), and where each of
 * `wanted` can come from. `startChapter` is the first chapter any work can be done in (2: the allies
 * who add SP per level join then).
 */
export function routeNeeds(
  route: string[],
  wanted: readonly AbilityId[],
  { startChapter = 2, target }: { startChapter?: number; target?: Stats } = {},
): Needs {
  const last = getWeapon(route.at(-1)!);
  const goal = target ?? last.maxStats;
  const weapons: WeaponNeeds[] = route.map((id, i) => {
    const w = getWeapon(id);
    const next = route[i + 1];
    const leaves = next ? buildUpRequirements(getWeapon(next)) : goal;
    // Built up into with exactly the requirement met, a weapon holds its base stats (the
    // requirement is the base less 10%, which the build-up adds back); the first starts at them.
    const arrives = { ...w.baseStats };
    const from =
      i === 0
        ? Math.max(startChapter, firstAcquire(id)?.chapter ?? startChapter)
        : Math.max(startChapter, killChapter(id));
    return {
      weaponId: id,
      from,
      kills: i === 0 ? [] : w.requiresKills,
      arrives,
      leaves,
      max: { ...w.maxStats },
      least: each((k) => Math.max(0, leaves[k] - arrives[k])),
      room: each((k) => Math.max(0, w.maxStats[k] - leaves[k])),
      abilities: [...w.abilities],
    };
  });
  // A weapon can't be held before the one before it.
  for (let i = 1; i < weapons.length; i++)
    weapons[i].from = Math.max(weapons[i].from, weapons[i - 1].from);

  const abilities = wanted.map((ability): AbilityNeeds => {
    const opposite = OPPOSITES[ability];
    // Carried along the route: merged in at each build-up, an opposite cancelling it.
    let carried: AbilityId[] = [];
    let broughtBy: string | undefined;
    route.forEach((id, i) => {
      const had = carried.includes(ability);
      carried =
        i === 0 ? [...getWeapon(id).abilities] : addAbilities(carried, getWeapon(id).abilities);
      if (carried.includes(ability) && !had) broughtBy = id;
      if (!carried.includes(ability)) broughtBy = undefined;
    });
    const cancelledBy = opposite
      ? route.filter((id) => getWeapon(id).abilities.includes(opposite))
      : [];
    const lastCancel = cancelledBy.length ? route.indexOf(cancelledBy.at(-1)!) : 0;
    const carriers = weaponData.weapons
      .filter((w) => w.abilities.includes(ability) && !route.includes(w.id))
      .map((w) => {
        const a = firstAcquire(w.id);
        return { weaponId: w.id, ...(a ? { chapter: a.chapter, gilda: a.gilda } : {}) };
      })
      .sort((a, b) => (a.chapter ?? 99) - (b.chapter ?? 99) || (a.gilda ?? 0) - (b.gilda ?? 0));
    const coin = coinFor(ability);
    return {
      ability,
      ...(broughtBy ? { broughtBy } : {}),
      cancelledBy,
      ...(broughtBy ? {} : { sphereFrom: route[lastCancel] }),
      carriers,
      ...(coin ? { coin: coinNeeds(ability, coin) } : {}),
    };
  });

  return {
    route,
    target: { ...goal },
    weapons,
    abilities,
    leastTotal: weapons.reduce((n, w) => n + sum(w.least), 0),
  };
}

export const statTotal = sum;
