// The planner's one entry point, for the CLI and the planner page: `planWeapon(options)`. The
// options say what to plan; anything left out takes a neutral default (no abilities, the target's
// base stats, the longest build-up chain), so a built-in plan passes its own (`builtinOptions` in
// cli/commands/plans.ts). No Node APIs: it runs in the browser too.
import { STAT_KEYS } from "@/lib/stat-keys";
import type { AbilityId, Stats } from "@/lib/schemas";
import { acquisitionOptions, getWeapon, weaponById } from "@/lib/planner/sources";
import type { ItemSet } from "@/lib/planner/candidates";
import { acquireChapter } from "@/lib/planner/types";
import { logger } from "@/lib/log";
import {
  buildPlan,
  MAX_WAY_LEVEL,
  runsPerPlan,
  type BuildOptions,
  type BuildResult,
  type Start,
} from "./build";
import { killChapter } from "./dates";
import type { Needs } from "./needs";

const log = logger("planner", "plan");

export { ITEM_SETS, type ItemSet } from "@/lib/planner/candidates";

export const VARIANTS = ["balanced", "gilda-max"] as const;
export type Variant = (typeof VARIANTS)[number];

export interface PlanWeaponOptions {
  /** The weapon to finish with. */
  target: string;
  /**
   * The build-up chain, weapon ids from the start weapon to the target, each building up into the
   * next. Default: the longest chain to the target (from `start.weapon` when given); Gilda max
   * plans every chain and keeps the one that costs least (`searchRoutes`).
   */
  route?: string[];
  /**
   * Plan every chain to the target (from `start.weapon` when given) and keep the plan with the
   * least ABS, then gilda (default: Gilda max without a route).
   */
  searchRoutes?: boolean;
  /** The weapon held at the start, when not as it is when first had. */
  start?: {
    /** Default: the route's first weapon (with a route, it must be that one). */
    weapon?: string;
    /** Its level (+0 by default); its SP is taken as spent: none held. */
    level?: number;
    /** Stats that differ from its base. */
    stats?: Partial<Stats>;
    /** Every ability it holds (default: its own). */
    abilities?: AbilityId[];
  };
  /** The first chapter work is done in (default 2; Gilda max: 8, the only chapter it may have). */
  fromChapter?: number;
  /** The chapter by the end of which the target is finished (default 7; 8 for Gilda max). */
  toChapter?: number;
  /** Abilities wanted on the target (default none). */
  abilities?: AbilityId[];
  /** Stats wanted on the target, each at least (default: its base stats). */
  endStats?: Partial<Stats>;
  /** Durability wanted on the target, at least (default 0, as first had). */
  endDurability?: number;
  /**
   * The weapon held at the end of each chapter but the last has at least this share of its own
   * maximum stats, from 0 to 1 (default 0: none).
   */
  floor?: number;
  /**
   * The route schedule (`BuildOptions.schedule`): the weapon held at the end of each chapter but
   * the last is the first on the route good enough for the next chapter's enemies, reached with its
   * Attack goal even where the chapter must grind for it (default off).
   */
  schedule?: boolean;
  /**
   * The first chapter an ability's coin may be bought in, from 2 to 8. Default: the planner
   * decides, between coins as soon as they are sold and from chapter 4 (`LATE_COINS`).
   */
  coinsFrom?: number;
  /**
   * Default `balanced`: follows the story. `gilda-max`: the least ABS with any gilda, everything in
   * chapter 8 (outside the story: its ABS is ground), where every item and coin is on sale.
   */
  variant?: Variant;
  /** Default `["everyday"]`; Gilda max `["crystals", "gems"]`. */
  items?: ItemSet[];
  /**
   * The way up to the target rather than a weapon used through the story (Flamingo's plan): the
   * plan made in one pass with all the story has paid by `toChapter`, the abilities required on
   * the target only (`BuildOptions.wayUp`). Not with Gilda max.
   */
  wayUp?: boolean;
  /** Gilda held at the start, beyond what the story pays (default 0). */
  startGilda?: number;
  /**
   * The highest level of a weapon on the way, from 1 to 99 (default +6, `MAX_WAY_LEVEL`); the last
   * weapon has no cap but the game's.
   */
  maxLevel?: number;
  /** The support allies' SP bonus per level (default 1, as in the game). */
  spBonus?: number;
  /** Told how far the planning is: `done` of `total` runs. */
  onProgress?: (done: number, total: number) => void;
}

/**
 * The held weapon's floor in a Balanced plan (the built-in plans and the planner page's): a third
 * of its maximum at the end of each chapter but the last. Measured over the ten targets against none, 1/4 and 1/2: 5% more ABS, 7% more
 * gilda and 29% more earning effort than none, for a weapon 44% stronger at the end of chapter 2,
 * 84% at chapter 3 and 56% at chapter 4 (1/4: dearer in ABS and weaker in chapter 4; 1/2: 15% more
 * ABS for little more strength).
 */
export const BALANCED_FLOOR = 1 / 3;

/** Options `planWeapon` can't plan: the message says which and why. */
export class PlanOptionsError extends Error {
  override name = "PlanOptionsError";
}

/** Every build-up chain from `from` to `target` (ids), whose kills are met by `byChapter`. */
export function chains(from: string, target: string, byChapter: number): string[][] {
  const out: string[][] = [];
  const walk = (id: string, path: string[]) => {
    if (id === target) return void out.push(path);
    for (const next of [...getWeapon(id).buildsUpTo].sort())
      if (killChapter(next) <= byChapter && !path.includes(next)) walk(next, [...path, next]);
  };
  walk(from, [from]);
  return out;
}

/** The first chapter a weapon can be had in other than by a build-up (held, bought, invented). */
const firstHad = (id: string) => Math.min(9, ...acquisitionOptions(id).map(acquireChapter));

/**
 * The default route: the longest chain to `target` (from `from`, or from any weapon that can be
 * had by `fromChapter` other than by a build-up), ties to the one whose ids come first (so the same
 * options always give the same route).
 */
export function longestChain(
  target: string,
  byChapter: number,
  from?: string,
  fromChapter = 2,
): string[] | undefined {
  return allChains(target, byChapter, from, fromChapter)[0];
}

/**
 * Every chain to `target` whose kills are met by `byChapter`, from `from` or from any weapon that
 * can be had by `fromChapter` other than by a build-up: the longest first, then by their ids.
 */
export function allChains(
  target: string,
  byChapter: number,
  from?: string,
  fromChapter = 2,
): string[][] {
  const starts = from
    ? [from]
    : [...weaponById.keys()].filter((id) => firstHad(id) <= fromChapter).sort();
  const all = starts.flatMap((s) => chains(s, target, byChapter));
  return all.sort((a, b) => b.length - a.length || a.join().localeCompare(b.join()));
}

/**
 * The longest chain to `target` from each weapon that can be had by `fromChapter` other than by a
 * build-up (`allChains`, one a start weapon): the start weapons a later start chooses between.
 */
export function startChains(target: string, byChapter: number, fromChapter: number): string[][] {
  const seen = new Set<string>();
  return allChains(target, byChapter, undefined, fromChapter).filter(
    (c) =>
      !seen.has(c[0]) &&
      !!seen.add(c[0]) &&
      acquisitionOptions(c[0]).some((a) => a.kind !== "have" && acquireChapter(a) <= fromChapter),
  );
}

/**
 * The first chapter `target` can be finished by from `from` (or from any weapon had by
 * `fromChapter`): the first whose kills some chain meets (9: none).
 */
export function earliestFinish(target: string, from?: string, fromChapter = 2): number {
  for (let c = fromChapter; c <= 8; c++) if (longestChain(target, c, from, fromChapter)) return c;
  return 9;
}

/** The weapon ids nearest to `id` (by shared start), for an error message. */
const nearest = (id: string) =>
  [...weaponById.keys()]
    .map((k) => [k, commonPrefix(k, id)] as const)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([k]) => k);
const commonPrefix = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
};
const known = (id: string, what: string) => {
  if (!weaponById.has(id))
    throw new PlanOptionsError(
      `${what}: no weapon '${id}' (did you mean ${nearest(id).join(", ")}?)`,
    );
};

/** The options checked and with their defaults; what the builder is given. */
export interface ResolvedOptions {
  /** The route given, or the default (the longest chain); see `routes`. */
  route: string[];
  /** When the routes are searched: every chain to plan, `route` among them. */
  routes?: string[][];
  start?: Start;
  fromChapter: number;
  toChapter: number;
  abilities: AbilityId[];
  endStats: Stats;
  endDurability: number;
  floor: number;
  schedule?: boolean;
  coinsFrom?: number;
  variant: Variant;
  wayUp?: boolean;
  maxLevel: number;
  items: ItemSet[];
  startGilda: number;
  spBonus: number;
}

/** Checks `o` and fills in the defaults; throws `PlanOptionsError` on options it can't plan. */
export function resolveOptions(o: PlanWeaponOptions): ResolvedOptions {
  known(o.target, "target");
  const variant = o.variant ?? "balanced";
  const gildaMax = variant === "gilda-max";
  const fromChapter = o.fromChapter ?? (gildaMax ? 8 : 2);
  const toChapter = o.toChapter ?? (gildaMax ? 8 : 7);
  if (gildaMax && (fromChapter !== 8 || toChapter !== 8))
    throw new PlanOptionsError(
      "a Gilda max plan is in chapter 8 alone (fromChapter and toChapter 8)",
    );
  if (!Number.isInteger(fromChapter) || fromChapter < 2 || fromChapter > 8)
    throw new PlanOptionsError(`fromChapter must be a chapter from 2 to 8 (got ${fromChapter})`);
  if (!Number.isInteger(toChapter) || toChapter < fromChapter || toChapter > 8)
    throw new PlanOptionsError(
      `toChapter must be a chapter from fromChapter (${fromChapter}) to 8 (got ${toChapter})`,
    );

  let route: string[];
  if (o.route) {
    for (const id of o.route) known(id, "route");
    if (o.route.at(-1) !== o.target)
      throw new PlanOptionsError(`route must end with the target, ${o.target}`);
    if (o.start?.weapon && o.start.weapon !== o.route[0])
      throw new PlanOptionsError(
        `route must start with the start weapon, ${o.start.weapon} (it starts with ${o.route[0]})`,
      );
    for (let i = 1; i < o.route.length; i++) {
      const [a, b] = [o.route[i - 1], o.route[i]];
      if (!getWeapon(a).buildsUpTo.includes(b))
        throw new PlanOptionsError(`route: ${a} does not build up into ${b}`);
      if (killChapter(b) > toChapter)
        throw new PlanOptionsError(
          `route: ${b} needs kills from chapter ${killChapter(b)}, after toChapter ${toChapter}`,
        );
    }
    route = o.route;
  } else {
    if (o.start?.weapon) known(o.start.weapon, "start weapon");
    const found = longestChain(o.target, toChapter, o.start?.weapon, fromChapter);
    if (!found)
      throw new PlanOptionsError(
        o.start?.weapon
          ? `${o.start.weapon} has no build-up path to ${o.target} by chapter ${toChapter}`
          : `no build-up path to ${o.target} by chapter ${toChapter}`,
      );
    route = found;
  }
  // A later start with no weapon held: the start weapon is chosen, each weapon to be bought or
  // invented by then tried on its longest chain (`startChains`), the plan bought there.
  const choose = fromChapter > 2 && !gildaMax && !o.route && !o.start && !o.searchRoutes;
  if (choose) route = startChains(o.target, toChapter, fromChapter)[0] ?? route;
  const search = o.searchRoutes ?? (gildaMax && !o.route);
  if (search && o.route)
    throw new PlanOptionsError("searchRoutes plans every route: give no route");
  const routes = search
    ? allChains(o.target, toChapter, o.start?.weapon, fromChapter)
    : choose
      ? startChains(o.target, toChapter, fromChapter)
      : undefined;

  for (const [what, stats] of [
    ["start stats", o.start?.stats],
    ["endStats", o.endStats],
  ] as const) {
    const bad = Object.keys(stats ?? {}).find((k) => !(STAT_KEYS as readonly string[]).includes(k));
    if (bad) throw new PlanOptionsError(`${what}: '${bad}' is not one of ${STAT_KEYS.join(", ")}`);
  }
  const first = getWeapon(route[0]);
  const s = o.start ?? {};
  for (const k of STAT_KEYS)
    if ((s.stats?.[k] ?? 0) > first.maxStats[k])
      throw new PlanOptionsError(
        `start stats: ${k} ${s.stats![k]} is over ${first.id}'s maximum ${first.maxStats[k]}`,
      );
  const target = getWeapon(o.target);
  const endStats = { ...target.baseStats, ...o.endStats };
  for (const k of STAT_KEYS)
    if (endStats[k] > target.maxStats[k])
      throw new PlanOptionsError(
        `endStats: ${k} ${endStats[k]} is over ${target.id}'s maximum ${target.maxStats[k]}`,
      );
  // The builder plans a held start weapon from `start`; from the beginning (chapter 2, as first
  // had; Gilda max in chapter 8) it buys or invents the first weapon itself.
  const held =
    (fromChapter !== 2 && !gildaMax && !choose) ||
    s.level !== undefined ||
    s.stats !== undefined ||
    s.abilities !== undefined;
  const start: Start | undefined = held
    ? {
        chapter: fromChapter,
        weaponId: route[0],
        ...(s.level !== undefined ? { level: s.level, sp: 0 } : {}),
        ...(s.stats ? { stats: s.stats } : {}),
        ...(s.abilities ? { abilities: s.abilities } : {}),
      }
    : undefined;

  const endDurability = o.endDurability ?? 0;
  if (!Number.isInteger(endDurability) || endDurability < 0 || endDurability > target.maxDu)
    throw new PlanOptionsError(
      `endDurability must be from 0 to ${target.id}'s maximum ${target.maxDu} (got ${endDurability})`,
    );
  const floor = o.floor ?? 0;
  if (!(floor >= 0 && floor <= 1))
    throw new PlanOptionsError(`floor must be a share from 0 to 1 (got ${floor})`);
  const coinsFrom = o.coinsFrom;
  if (coinsFrom !== undefined && (!Number.isInteger(coinsFrom) || coinsFrom < 2 || coinsFrom > 8))
    throw new PlanOptionsError(`coinsFrom must be a chapter from 2 to 8 (got ${coinsFrom})`);
  const maxLevel = o.maxLevel ?? MAX_WAY_LEVEL;
  if (!Number.isInteger(maxLevel) || maxLevel < 1 || maxLevel > 99)
    throw new PlanOptionsError(`maxLevel must be a level from 1 to 99 (got ${maxLevel})`);
  if (o.wayUp && gildaMax)
    throw new PlanOptionsError("wayUp is a story plan's: not with Gilda max");
  const items = o.items ?? (gildaMax ? ["crystals", "gems"] : ["everyday"]);
  if (!items.length) throw new PlanOptionsError("items: at least one item set");
  if (o.startGilda !== undefined && !(Number.isInteger(o.startGilda) && o.startGilda >= 0))
    throw new PlanOptionsError(`startGilda must be a whole number of gilda (got ${o.startGilda})`);

  return {
    route,
    ...(routes ? { routes } : {}),
    ...(start ? { start } : {}),
    fromChapter,
    toChapter,
    abilities: [...(o.abilities ?? [])].sort(),
    endStats,
    endDurability,
    floor,
    ...(o.schedule ? { schedule: true } : {}),
    ...(coinsFrom !== undefined ? { coinsFrom } : {}),
    variant,
    ...(o.wayUp ? { wayUp: true } : {}),
    maxLevel,
    items,
    startGilda: o.startGilda ?? 0,
    spBonus: o.spBonus ?? 1,
  };
}

type PlanWeaponResult = BuildResult & { needs: Needs; options: ResolvedOptions };

/**
 * The better of two plans: finished, valid, then the least ABS, then gilda (a route search; for a
 * story plan the builder weighs more than that within a route).
 */
function better(a: PlanWeaponResult, b: PlanWeaponResult): boolean {
  const key = (r: PlanWeaponResult) => [
    r.finished === undefined ? 1 : 0,
    r.errors.length ? 1 : 0,
    Math.round(r.spent.reduce((n, x) => n + x.abs, 0)),
    Math.round(r.spent.reduce((n, x) => n + x.gilda, 0)),
  ];
  const [x, y] = [key(a), key(b)];
  const i = x.findIndex((v, n) => v !== y[n]);
  return i >= 0 && x[i] < y[i];
}

/** Plans `options.target` (see `PlanWeaponOptions`); the same options give the same plan. */
export async function planWeapon(options: PlanWeaponOptions): Promise<PlanWeaponResult> {
  const r = resolveOptions(options);
  log.info("planning {target} on {route}, chapters {from} to {to}", {
    target: options.target,
    route: r.route.join(" → "),
    from: r.fromChapter,
    to: r.toChapter,
  });
  const routes = r.routes ?? [r.route];
  let done = 0;
  let total = 0;
  const build = (route: string[]): BuildOptions => ({
    route,
    wanted: r.abilities,
    spBonus: r.spBonus,
    finishBy: r.toChapter,
    endStats: r.endStats,
    endDurability: r.endDurability,
    ...(r.floor ? { floor: r.floor } : {}),
    ...(r.schedule ? { schedule: true } : {}),
    ...(r.coinsFrom !== undefined ? { coinsFrom: r.coinsFrom } : {}),
    ...(r.startGilda ? { startGilda: r.startGilda } : {}),
    ...(options.onProgress ? { onRun: () => options.onProgress!(++done, total) } : {}),
    ...(r.start ? { start: r.start } : {}),
    ...(r.items.length !== 1 || r.items[0] !== "everyday" ? { items: r.items } : {}),
    ...(r.variant === "gilda-max" ? { gildaFree: true, grind: true, startChapter: 8 } : {}),
    // A later start bought where it starts (the start weapon chosen, `startChains`).
    ...(!r.start && r.variant !== "gilda-max" && r.fromChapter > 2
      ? { startChapter: r.fromChapter }
      : {}),
    ...(r.wayUp ? { wayUp: true } : {}),
    maxLevel: r.maxLevel,
  });
  total = routes.reduce((n, route) => n + runsPerPlan(build(route)), 0);
  let best: PlanWeaponResult | undefined;
  for (const route of routes) {
    const made: PlanWeaponResult = { ...(await buildPlan(build(route))), options: { ...r, route } };
    if (routes.length > 1)
      log.info("route {route}: {abs} ABS, {gilda} gilda{state}", {
        route: route.join(" → "),
        abs: Math.round(made.spent.reduce((n, x) => n + x.abs, 0)),
        gilda: Math.round(made.spent.reduce((n, x) => n + x.gilda, 0)),
        state:
          made.finished === undefined ? ", not finished" : made.errors.length ? ", invalid" : "",
      });
    if (!best || better(made, best)) best = made;
  }
  return best!;
}
