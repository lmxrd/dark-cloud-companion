// The planner's one entry point, for the CLI and the planner page: `planWeapon(options)`. The
// variant (`variants.ts`) is the switch at the top: its rules and defaults make a solid plan from
// a target alone, and every other option overrides them (a built-in plan passes its route and
// abilities, `builtinOptions` in cli/commands/make.ts). No Node APIs: it runs in the browser too.
import * as z from "zod/mini";
import { STAT_KEYS, type StatKey } from "@/lib/weapons/stat-keys";
import { AbilityId, type Stats } from "@/lib/weapons/schemas";
import { acquisitionOptions, getWeapon, weaponById } from "@/lib/planner/inputs/sources";
import { ITEM_SETS, ItemSet } from "@/lib/planner/inputs/item-sets";
import { acquireChapter } from "@/lib/planner/types";
import { logger } from "@/lib/app/log";
import {
  buildPlan,
  MAX_WAY_LEVEL,
  runsPerPlan,
  type BuildOptions,
  type BuildResult,
  type Start,
} from "./build/build";
import { VARIANT_RULES, VARIANTS, Variant } from "./variants";
import { killChapter } from "./build/dates";
import { ABS_PER_FLOOR } from "./story/story";
import { firstFloorGoal } from "@/lib/weapons/goals";
import type { Needs } from "./build/needs";

const log = logger("planner", "plan");

export { ITEM_SETS, type ItemSet } from "@/lib/planner/inputs/candidates";

export { BALANCED_FLOOR, VARIANTS, VARIANT_RULES, type Variant } from "./variants";

/** A whole number from `min` to `max`. */
const between = (min: number, max: number) => z.int().check(z.minimum(min), z.maximum(max));
/** A chapter work can be done in: 2 to 8. */
const WorkChapter = between(2, 8);
type WorkChapter = z.infer<typeof WorkChapter>;
/** Stats given: any of the ten, each a whole number from 0 (a weapon's maximum is checked after). */
const StatsGiven = z.strictObject(
  Object.fromEntries(STAT_KEYS.map((k) => [k, z.optional(z.int().check(z.minimum(0)))])) as Record<
    StatKey,
    z.ZodMiniOptional<z.ZodMiniInt>
  >,
);
type StatsGiven = z.infer<typeof StatsGiven>;

export const PlanWeaponOptions = z.object({
  /** The weapon to finish with. */
  target: z.string(),
  /**
   * The build-up chain, weapon ids from the start weapon to the target, each building up into the
   * next. Default: the longest chain to the target (from `start.weapon` when given), or the
   * variant's choice (`searchRoutes`, `chooseStart`).
   */
  route: z.optional(z.array(z.string()).check(z.minLength(1))),
  /**
   * Plan every chain to the target (from `start.weapon` when given) and keep the plan with the
   * least ABS, then gilda (default: the variant's, Gilda max's; only without a route).
   */
  searchRoutes: z.optional(z.boolean()),
  /** The weapon held at the start, when not as it is when first had. */
  start: z.optional(
    z.object({
      /** Default: the route's first weapon (with a route, it must be that one). */
      weapon: z.optional(z.string()),
      /** Its level (+0 by default); its SP is taken as spent unless `sp` says what is held. */
      level: z.optional(between(0, 99)),
      /** SP held, not yet spent (default: none with a level, else its own). */
      sp: z.optional(between(0, 9999)),
      /** Stats that differ from its base. */
      stats: z.optional(StatsGiven),
      /** Every ability it holds (default: its own). */
      abilities: z.optional(z.array(AbilityId)),
    }),
  ),
  /** The first chapter work is done in (default: the variant's; Gilda max has chapter 8 alone). */
  fromChapter: z.optional(WorkChapter),
  /** The chapter by the end of which the target is finished (default: the variant's). */
  toChapter: z.optional(WorkChapter),
  /** Abilities wanted on the target (default: the variant's, `DEFAULT_ABILITIES`). */
  abilities: z.optional(z.array(AbilityId)),
  /** Stats wanted on the target, each at least, durability included (default: its maximum). */
  endStats: z.optional(StatsGiven),
  /**
   * The weapon held at the end of each chapter but the last has at least this share of its own
   * maximum stats, from 0 to 1 (default: the variant's, a third in Balanced plans).
   */
  floor: z.optional(z.number().check(z.minimum(0), z.maximum(1))),
  /**
   * The first chapter an ability's coin may be bought in, from 2 to 8 (default: as soon as sold;
   * Combine plans moves them within what the story pays).
   */
  coinsFrom: z.optional(WorkChapter),
  /**
   * Donny is recruited late, so Woody Tailor's Dark and Indestructible Coins, sold only until he is
   * recruited, may be bought, to chapter 4 (`LATE_RECRUIT_CHAPTER`). Default false: he is taken to be
   * recruited as soon as he can be, and the plan never buys them.
   */
  recruitLate: z.optional(z.boolean()),
  /**
   * The rules and defaults (`VARIANT_RULES`). Default `balanced`: follows the story. `gilda-max`:
   * the least ABS with any gilda, everything in chapter 8 (outside the story: its ABS is ground),
   * where every item and coin is on sale.
   */
  variant: z.optional(Variant),
  /** Default: the variant's (`["everyday"]`; Gilda max `["crystals", "gems"]`). */
  items: z.optional(z.array(ItemSet).check(z.minLength(1))),
  /** Gilda held at the start, beyond what the story pays (default 0). */
  startGilda: z.optional(z.int().check(z.minimum(0))),
  /**
   * The level a weapon on the way is kept to, from 1 to 99 (default +6, `MAX_WAY_LEVEL`): a soft
   * cap, passed where banking SP there is cheaper overall or the plan could not finish otherwise
   * (`BEYOND_CAP`); the last weapon has no cap but the game's.
   */
  maxLevel: z.optional(between(1, 99)),
  /** The support allies' SP bonus per level, 0 or 1 (default: the variant's, 1, as in the game). */
  spBonus: z.optional(between(0, 1)),
});

export type PlanWeaponOptions = z.infer<typeof PlanWeaponOptions> & {
  /** Told how far the planning is: `done` of `total` runs. */
  onProgress?: (done: number, total: number) => void;
};

/** What each option must be, by its path (an option's own, else its parent's), for the message. */
const MUST_BE: Record<string, string> = {
  target: "a weapon id",
  route: "weapon ids, at least one",
  searchRoutes: "true or false",
  start: "a start weapon",
  "start.weapon": "a weapon id",
  "start.level": "a level from 0 to 99",
  "start.sp": "SP from 0 to 9999",
  "start.stats": "whole numbers from 0",
  "start.abilities": `abilities (${AbilityId.options.join(", ")})`,
  fromChapter: "a chapter from 2 to 8",
  toChapter: "a chapter from 2 to 8",
  abilities: `abilities (${AbilityId.options.join(", ")})`,
  endStats: "whole numbers from 0",
  floor: "a share from 0 to 1",
  coinsFrom: "a chapter from 2 to 8",
  recruitLate: "true or false",
  variant: `a variant (${VARIANTS.join(", ")})`,
  items: `item sets (${ITEM_SETS.join(", ")}), at least one`,
  startGilda: "a whole number of gilda",
  maxLevel: "a level from 1 to 99",
  spBonus: "0 or 1",
};

/** The first thing wrong with options that don't parse, as a `PlanOptionsError`. */
function optionsError(error: z.core.$ZodError, o: unknown): PlanOptionsError {
  const issue = error.issues[0];
  const key = issue.path.filter((p) => typeof p === "string").join(".");
  if (issue.code === "unrecognized_keys")
    return new PlanOptionsError(`${key}: '${issue.keys[0]}' is not one of ${STAT_KEYS.join(", ")}`);
  const what = MUST_BE[key] ?? MUST_BE[key.split(".").slice(0, -1).join(".")];
  const got = issue.path.reduce<unknown>(
    (v, p) => (v as Record<PropertyKey, unknown> | undefined)?.[p],
    o,
  );
  return new PlanOptionsError(
    what ? `${key} must be ${what} (got ${JSON.stringify(got)})` : `${key}: ${issue.message}`,
  );
}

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
  /** A later start choosing its weapon: `routes` are the start weapons' chains (`startChains`). */
  chooseStart?: true;
  start?: Start;
  fromChapter: number;
  toChapter: number;
  abilities: AbilityId[];
  endStats: Stats;
  floor: number;
  coinsFrom?: number;
  recruitLate?: true;
  variant: Variant;
  maxLevel: number;
  items: ItemSet[];
  startGilda: number;
  spBonus: number;
}

/** Checks `o` and fills in the defaults; throws `PlanOptionsError` on options it can't plan. */
export function resolveOptions(given: PlanWeaponOptions): ResolvedOptions {
  const parsed = PlanWeaponOptions.safeParse(given);
  if (!parsed.success) throw optionsError(parsed.error, given);
  const o = parsed.data;
  known(o.target, "target");
  const variant = o.variant ?? "balanced";
  const rules = VARIANT_RULES[variant];
  const gildaMax = variant === "gilda-max";
  const fromChapter = o.fromChapter ?? rules.fromChapter;
  const toChapter = o.toChapter ?? rules.toChapter;
  if (toChapter < fromChapter)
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
  const choose = rules.chooseStart && fromChapter > 2 && !o.route && !o.start && !o.searchRoutes;
  if (choose) route = startChains(o.target, toChapter, fromChapter)[0] ?? route;
  const search = o.searchRoutes ?? (rules.searchRoutes && !o.route);
  if (search && o.route)
    throw new PlanOptionsError("searchRoutes plans every route: give no route");
  const routes = search
    ? allChains(o.target, toChapter, o.start?.weapon, fromChapter)
    : choose
      ? startChains(o.target, toChapter, fromChapter)
      : undefined;

  const first = getWeapon(route[0]);
  const s = o.start ?? {};
  for (const k of STAT_KEYS)
    if ((s.stats?.[k] ?? 0) > first.maxStats[k])
      throw new PlanOptionsError(
        `start stats: ${k} ${s.stats![k]} is over ${first.id}'s maximum ${first.maxStats[k]}`,
      );
  const target = getWeapon(o.target);
  const endStats = { ...target.maxStats, ...o.endStats };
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
    s.sp !== undefined ||
    s.stats !== undefined ||
    s.abilities !== undefined;
  const start: Start | undefined = held
    ? {
        chapter: fromChapter,
        weaponId: route[0],
        ...(s.level !== undefined ? { level: s.level, sp: 0 } : {}),
        ...(s.sp !== undefined ? { sp: s.sp } : {}),
        ...(s.stats ? { stats: s.stats } : {}),
        ...(s.abilities ? { abilities: s.abilities } : {}),
      }
    : undefined;

  const floor = o.floor ?? rules.floor;
  const coinsFrom = o.coinsFrom;
  const maxLevel = o.maxLevel ?? MAX_WAY_LEVEL;
  const items = o.items ?? rules.items;

  return {
    route,
    ...(routes ? { routes } : {}),
    ...(choose ? { chooseStart: true as const } : {}),
    ...(start ? { start } : {}),
    fromChapter,
    toChapter,
    abilities: [...(o.abilities ?? rules.abilities)].sort(),
    endStats,
    floor,
    ...(coinsFrom !== undefined ? { coinsFrom } : {}),
    ...(o.recruitLate ? { recruitLate: true as const } : {}),
    variant,
    maxLevel,
    items,
    startGilda: o.startGilda ?? 0,
    spBonus: o.spBonus ?? rules.spBonus,
  };
}

type PlanWeaponResult = BuildResult & { needs: Needs; options: ResolvedOptions };

/**
 * The better of two plans: finished, valid, then the least ABS, then the least effort (each
 * chapter's ABS in floors' worth of it, `ABS_PER_FLOOR`, as the plan measure counts it), then
 * gilda (a route search; for a story plan the builder weighs more than that within a route).
 */
function better(a: PlanWeaponResult, b: PlanWeaponResult): boolean {
  const key = (r: PlanWeaponResult) => [
    r.finished === undefined ? 1 : 0,
    r.errors.length ? 1 : 0,
    Math.round(r.spent.reduce((n, x) => n + x.abs, 0)),
    Math.round(r.spent.reduce((n, x, c) => n + x.abs / (ABS_PER_FLOOR[c] || 1), 0) * 100),
    Math.round(r.spent.reduce((n, x) => n + x.gilda, 0)),
  ];
  const [x, y] = [key(a), key(b)];
  const i = x.findIndex((v, n) => v !== y[n]);
  return i >= 0 && x[i] < y[i];
}

/**
 * How much more ABS than the cheapest a later start may spend for a stronger start weapon
 * (`chosenStart`): 5%. Measured on late starts of ten final weapons from chapters 3 to 7
 * (2026-12-11): the start weapon changes in 21 of 50, for 1.1% more ABS in all, its Attack against
 * the start chapter's first floor 0.46 → 0.57 on average (3%: 0.6% more ABS, 0.54; 10%: 2.9%, 0.66).
 * Strength at the ends of chapters hardly differs: the schedule holds it for every start weapon.
 */
export const START_ALLOWANCE = 0.05;

/**
 * How strong a start weapon is where the plan starts: its Attack as bought against the Attack the
 * first floor of the start chapter calls for (`firstFloorGoal`), at most 1, to two decimals.
 */
export function startStrength(weaponId: string, chapter: number): number {
  const goal = firstFloorGoal(weaponId, chapter);
  if (goal <= 0) return 1;
  return Math.round(Math.min(1, getWeapon(weaponId).baseStats.at / goal) * 100) / 100;
}

/**
 * The plan a later start keeps of its start weapons' plans: of those finished and valid within
 * `START_ALLOWANCE` of the least ABS, the one with the strongest start weapon (`startStrength`),
 * then the better (`better`). The cheapest start weapon is often far too weak for the chapter it
 * starts in (Classic Gun from chapter 6: 6% of the Attack its first floor calls for).
 */
function chosenStart(made: PlanWeaponResult[], fromChapter: number): PlanWeaponResult {
  let best = made[0];
  for (const m of made.slice(1)) if (better(m, best)) best = m;
  if (best.finished === undefined || best.errors.length) return best;
  const absOf = (r: PlanWeaponResult) => Math.round(r.spent.reduce((n, x) => n + x.abs, 0));
  const limit = absOf(best) * (1 + START_ALLOWANCE);
  const strength = (r: PlanWeaponResult) => startStrength(r.options.route[0], fromChapter);
  let pick = best;
  for (const m of made)
    if (
      m.finished !== undefined &&
      !m.errors.length &&
      absOf(m) <= limit &&
      (strength(m) > strength(pick) || (strength(m) === strength(pick) && better(m, pick)))
    )
      pick = m;
  return pick;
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
  const rules = VARIANT_RULES[r.variant];
  // With several routes and gilda held at the start, every route is planned without that gilda
  // first, and only those in the running (within `START_ALLOWANCE` of the least ABS) are planned
  // with it, to choose among (`buildPlan` keeps the better of with and without): a plan that
  // spends it is planned twice, and with it each run takes about twice as long. Measured
  // (2026-12-21): `docs/planning.md`, "Gilda held at the start".
  const routeGildaLater = routes.length > 1 && !!r.startGilda && !rules.gildaFree;
  const build = (route: string[], startGilda = r.startGilda): BuildOptions => ({
    ...rules.solve,
    route,
    wanted: r.abilities,
    spBonus: r.spBonus,
    finishBy: r.toChapter,
    endStats: r.endStats,
    ...(r.floor ? { floor: r.floor } : {}),
    // The schedule over several chapters only: a plan of one has no chapter to end strong for.
    ...(rules.schedule && r.toChapter > r.fromChapter ? { schedule: true } : {}),
    ...(r.coinsFrom !== undefined ? { coinsFrom: r.coinsFrom } : {}),
    ...(r.recruitLate ? { recruitLate: true } : {}),
    ...(startGilda ? { startGilda } : {}),
    ...(options.onProgress ? { onRun: () => options.onProgress!(++done, total) } : {}),
    ...(r.start ? { start: r.start } : {}),
    ...(r.items.length !== 1 || r.items[0] !== "everyday" ? { items: r.items } : {}),
    ...(rules.leastAbs ? { leastAbs: true } : {}),
    // Free gilda; in a plan of one chapter (Gilda max's own, chapter 8) the ABS ground from the
    // start, over several what the story pays.
    ...(rules.gildaFree
      ? { gildaFree: true, ...(r.fromChapter === r.toChapter ? { grind: true } : {}) }
      : {}),
    // A later start with no weapon held: bought where it starts (Gilda max's in chapter 8; a
    // chosen start weapon, `startChains`).
    ...(!r.start && r.fromChapter > 2 ? { startChapter: r.fromChapter } : {}),
    maxLevel: r.maxLevel,
  });
  total = routeGildaLater
    ? routes.reduce((n, route) => n + runsPerPlan(build(route, 0)), 0)
    : routes.reduce((n, route) => n + runsPerPlan(build(route)), 0);
  let best: PlanWeaponResult | undefined;
  const made: PlanWeaponResult[] = [];
  for (const route of routes) {
    const plan: PlanWeaponResult = {
      ...(await buildPlan(build(route, routeGildaLater ? 0 : r.startGilda))),
      options: { ...r, route },
    };
    made.push(plan);
    if (routes.length > 1)
      log.info("route {route}: {abs} ABS, {gilda} gilda{state}", {
        route: route.join(" → "),
        abs: Math.round(plan.spent.reduce((n, x) => n + x.abs, 0)),
        gilda: Math.round(plan.spent.reduce((n, x) => n + x.gilda, 0)),
        state:
          plan.finished === undefined ? ", not finished" : plan.errors.length ? ", invalid" : "",
      });
    if (!best || better(plan, best)) best = plan;
  }
  if (!routeGildaLater) return r.chooseStart ? chosenStart(made, r.fromChapter) : best!;
  const absOf = (p: PlanWeaponResult) => p.spent.reduce((n, x) => n + x.abs, 0);
  const valid = made.filter((p) => p.finished !== undefined && !p.errors.length);
  const least = Math.min(...valid.map(absOf));
  const running = valid.length
    ? valid.filter((p) => absOf(p) <= least * (1 + START_ALLOWANCE))
    : [r.chooseStart ? chosenStart(made, r.fromChapter) : best!];
  total += running.reduce((n, p) => n + runsPerPlan(build(p.options.route)), 0);
  const withGilda: PlanWeaponResult[] = [];
  for (const p of running) {
    const route = p.options.route;
    withGilda.push({ ...(await buildPlan(build(route))), options: { ...r, route } });
  }
  if (r.chooseStart) return chosenStart(withGilda, r.fromChapter);
  return withGilda.reduce((a, b) => (better(b, a) ? b : a));
}
