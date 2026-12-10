// The planner's one entry point, for the CLI and (later) the app: `planWeapon(options)`. The
// options say what to plan; anything left out takes a neutral default (no abilities, the target's
// base stats, the longest build-up chain), so a built-in plan passes its own (`builtinOptions`).
// No Node APIs: it is to run in the browser too.
import { STAT_KEYS, type AbilityId, type Stats } from "@/lib/schemas";
import { acquisitionOptions, getWeapon, weaponById } from "@/lib/planner/sources";
import { acquireChapter } from "@/lib/planner/types";
import { logger } from "@/lib/log";
import {
  buildPlan,
  RUNS_PER_PLAN,
  type BuildOptions,
  type BuildResult,
  type SolveLimit,
  type Start,
} from "./build";
import { killChapter } from "./dates";
import type { Needs } from "./needs";

const log = logger("planner", "plan");

export const VARIANTS = ["balanced", "gilda-max"] as const;
export type Variant = (typeof VARIANTS)[number];
/** The bought items a plan may use: everyday items (one per stat), crystals, gems. */
export const ITEM_SETS = ["everyday", "crystals", "gems"] as const;
export type ItemSet = (typeof ITEM_SETS)[number];

export interface PlanWeaponOptions {
  /** The weapon to finish with. */
  target: string;
  /**
   * The build-up chain, weapon ids from the start weapon to the target, each building up into the
   * next. Default: the longest chain to the target (from `start.weapon` when given).
   */
  route?: string[];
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
  /** The first chapter work is done in (default 2). */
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
  /** Default `balanced`. */
  variant?: Variant;
  /** Default `["everyday"]`. */
  items?: ItemSet[];
  /** Gilda held at the start, beyond what the story pays (default 0). */
  startGilda?: number;
  /** The support allies' SP bonus per level (default 1, as in the game). */
  spBonus?: number;
  /**
   * The most work one step's solve may do (default `SOLVE_LIMIT`): a work limit, so the same
   * options give the same plan on any machine.
   */
  solveLimit?: SolveLimit;
  /** Told how far the planning is: `done` of `total` runs. */
  onProgress?: (done: number, total: number) => void;
}

/**
 * The held weapon's floor in a Balanced plan (the built-in plans and the planner page's): a third of its maximum at the end of each chapter
 * but the last. Measured over the ten targets against none, 1/4 and 1/2: 5% more ABS, 7% more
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
  const starts = from
    ? [from]
    : [...weaponById.keys()].filter((id) => firstHad(id) <= fromChapter).sort();
  const all = starts.flatMap((s) => chains(s, target, byChapter));
  all.sort((a, b) => b.length - a.length || a.join().localeCompare(b.join()));
  return all[0];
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
  route: string[];
  start?: Start;
  fromChapter: number;
  toChapter: number;
  abilities: AbilityId[];
  endStats: Stats;
  endDurability: number;
  floor: number;
  variant: Variant;
  items: ItemSet[];
  startGilda: number;
  spBonus: number;
}

/** Checks `o` and fills in the defaults; throws `PlanOptionsError` on options it can't plan. */
export function resolveOptions(o: PlanWeaponOptions): ResolvedOptions {
  known(o.target, "target");
  const variant = o.variant ?? "balanced";
  const fromChapter = o.fromChapter ?? 2;
  const toChapter = o.toChapter ?? (variant === "gilda-max" ? 8 : 7);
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
  // had) it buys or invents the first weapon itself.
  const held =
    fromChapter !== 2 ||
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
  const items = o.items ?? ["everyday"];
  // Not built yet: say so rather than plan something else.
  if (variant !== "balanced") throw new PlanOptionsError("the Gilda max variant is not built yet");
  if (items.some((i) => i !== "everyday"))
    throw new PlanOptionsError("only everyday items are built yet");
  if (o.startGilda !== undefined && !(Number.isInteger(o.startGilda) && o.startGilda >= 0))
    throw new PlanOptionsError(`startGilda must be a whole number of gilda (got ${o.startGilda})`);

  return {
    route,
    ...(start ? { start } : {}),
    fromChapter,
    toChapter,
    abilities: [...(o.abilities ?? [])].sort(),
    endStats,
    endDurability,
    floor,
    variant,
    items,
    startGilda: o.startGilda ?? 0,
    spBonus: o.spBonus ?? 1,
  };
}

export type PlanWeaponResult = BuildResult & { needs: Needs; options: ResolvedOptions };

/** Plans `options.target` (see `PlanWeaponOptions`); the same options give the same plan. */
export async function planWeapon(options: PlanWeaponOptions): Promise<PlanWeaponResult> {
  const r = resolveOptions(options);
  log.info("planning {target} on {route}, chapters {from} to {to}", {
    target: options.target,
    route: r.route.join(" → "),
    from: r.fromChapter,
    to: r.toChapter,
  });
  let done = 0;
  const build: BuildOptions = {
    route: r.route,
    wanted: r.abilities,
    spBonus: r.spBonus,
    finishBy: r.toChapter,
    endStats: r.endStats,
    endDurability: r.endDurability,
    ...(r.floor ? { floor: r.floor } : {}),
    ...(r.startGilda ? { startGilda: r.startGilda } : {}),
    ...(options.solveLimit ? { solveLimit: options.solveLimit } : {}),
    ...(options.onProgress ? { onRun: () => options.onProgress!(++done, RUNS_PER_PLAN) } : {}),
    ...(r.start ? { start: r.start } : {}),
  };
  return { ...(await buildPlan(build)), options: r };
}
