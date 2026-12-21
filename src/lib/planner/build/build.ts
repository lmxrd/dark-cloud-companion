// The planner's builder: chapter by chapter along a fixed route, every chapter spending the same
// share of the ABS it pays, the smallest share that still finishes by `finishBy`. Within a chapter
// the weapon held is worked on a step at a time: the wanted abilities due now go in first, then a
// small solve (HiGHS) of the step's levels, items and spheres (side weapons from the catalogue,
// filled with the items the weapon needs) meets the next build-up's requirement (or, on the last
// weapon, the goal) at the least cost, and buys points that last to the goal at a price. A build-up
// happens once its kills are met and the weapon meets its requirement (SP carries over). Gilda: what
// is spent by a chapter never exceeds what the story has paid by then. Every result is replayed by
// the simulator (`simulatePlan`). How it works and what was measured: docs/planning.md.
import { SOLVE_SETUP } from "../variants";
import { DAMAGE_STAT_KEYS } from "@/lib/weapons/stat-keys";
import type { AbilityId, DamageStatKey, Stats } from "@/lib/weapons/schemas";
import {
  absForNextLevel,
  attackTransfer,
  buildUp,
  buildUpBonus,
  buildUpRequirements,
  canBuildUp,
  freshState,
  levelUp,
  MAX_LEVEL as GAME_MAX_LEVEL,
  sphereFromWeapon,
  SPECTRUMIZE_KEEP,
  synth,
  type WeaponState,
} from "@/lib/weapons/mechanics";
import { simulatePlan } from "@/lib/planner/simulate";
import {
  acquisitionOptions,
  allyBonus,
  coinFor,
  soldIn,
  getWeapon,
  synthSourceByName,
} from "@/lib/planner/inputs/sources";
import type { ItemSet } from "@/lib/planner/inputs/candidates";
import { ABS_PER_FLOOR, storyTotals } from "@/lib/planner/story/story";
import {
  solveLp,
  toLp,
  type LpModel,
  type LpRow,
  type LpSolution,
} from "@/lib/planner/build/highs";
import { logger } from "@/lib/app/log";
import {
  acquireChapter,
  acquireGilda,
  type Acquire,
  type Stage,
  type SynthUse,
} from "@/lib/planner/types";
import {
  ABILITY_SOURCES,
  ATTACK_ITEM,
  catalogue,
  type Catalogue,
  type SphereOption,
} from "../inputs/catalogue";
import { attackGoal as goalFor, milestones } from "./schedule";
import { killChapter, type ItemDate } from "./dates";
import { routeNeeds, type Needs } from "./needs";

const log = logger("planner", "build");

/** How a plan spreads its work over the chapters (decided 2026-12-09 and 2026-12-10, `.local/plan.md`). */
export const RULE = "every chapter spends the same share of its ABS pay";
/**
 * A scheduled plan's rule (`BuildOptions.schedule`, the Balanced plans): the weapon held at each
 * chapter's end set up front, the rest spread as `RULE` says.
 */
export const SCHEDULE_RULE =
  "each chapter ends on a weapon strong enough for the next chapter's first floor, the rest spread by each chapter's ABS pay";

/** Abilities placed first: they pay for the rest. */
const FIRST: AbilityId[] = ["abs-up", "wealth"];

/**
 * Most spheres one step (a weapon in a chapter) takes: 2 in chapter 2 (two True Battle Wrenches hold
 * twice the stats of one, where a sphere of one material fills a shell to its maximum of 19), 3 in
 * chapters 3 to 5, 4 in chapter 6, 5 in chapter 7.
 */
export const sphereCap = (chapter: number) =>
  chapter <= 2 ? 2 : chapter <= 5 ? 3 : chapter === 6 ? 4 : 5;

/**
 * How much dearer an SP is while SP is short (for the next build-up, or for the rest of the route)
 * than the level that pays for it. Tried on Island King: 8 spent the least ABS (58,408; 1: 68,512;
 * 32: 60,768; choosing by points per SP alone: 70,440).
 */
const SCARCE_SP = 8;
/**
 * What the small solve pays at most, in ABS, for a point beyond the next requirement (room toward
 * the goal, or the floor); the requirement itself is met at any cost. Tried on Island King
 * (2026-12-09, with room counted and the +4 cap): 20 spent the least (C 44,104, A 42,488; 10: 46,736
 * / 45,984; 45: 44,240 / 45,240; 90: 45,000 / 47,504).
 */
const POINT_PRICE = 20;
/** Points an SP is counted at when judging whether SP is short: an item's 2 a point. */
const POINTS_PER_SP = 2;
/**
 * Highest level of a weapon on the way. Tried on Island King (2026-12-09): +4 spent the least, as
 * the old solver's plans did (+7: the most points banked but levels 5–7 are dear; +3: too little SP).
 */
const LEVEL_CAP = 4;
/**
 * How much more a point beyond the requirement is worth in chapter 2 than in the last chapter.
 * Tried on Island King (2026-12-09): 0.5 made A cheaper too (44,192 → 43,896 ABS).
 */
const EARLY_ROOM = 0.5;
/*
 * With a floor or a schedule, the held weapon also leaves a chapter with the Attack at which the
 * median enemy of the next chapter's first floor takes at most `GOAL_COMBOS` (four) of its full combos
 * (`attackGoal` in `schedule.ts`: the game's damage formula, no element stats), up to the
 * weapon's own maximum. Without a schedule, a weapon whose maximum falls short of it builds up into
 * the next one; with one (the Balanced plans'), the chapter's milestone says which weapon. Measured
 * in docs/planning.md ("A floor for the weapon held", "The route schedule").
 */
/**
 * The early bonus in choosing between plans (`planScore`), in ABS: per stat point at the end of
 * chapters 2 to 6, and per chapter a wanted ability arrives early. Tried on Island King: 2 and 400
 * made A stronger in every chapter, Poison a chapter earlier, for 448 ABS more (1 and 200: no
 * change).
 */
const EARLY_POINT = 2;
const EARLY_ABILITY = 400;
/** Shares above the least share that finishes, tried for the early bonus, in percent. */
const SHARE_STEPS = [2, 5, 10];
/**
 * The item for the last weapon's durability: Sticky Clay, +2 for an SP and 20 gilda at Conda's
 * Goods from chapter 2, the cheapest of the durability items (the amulets cost 50).
 */
const DU_ITEM = { name: "Sticky Clay", gains: {}, du: 2, price: 20, chapter: 2 };
/**
 * Element points synthed past what the weapon can use are not charged: tried on Island King
 * (2026-12-09), a charge made plans dearer (A 41,504 ABS; 30 a point: 43,968; 200: 46,808), since
 * almost every sphere spills a few points into stats already full.
 */
/** Most points a stat may be short of a build-up's requirement for items to go straight on. */
const LOOSE_POINTS = 2;
/** The last weapon has no cap of the planner's: the game's highest level. */
const LAST_LEVEL_CAP = GAME_MAX_LEVEL;
/**
 * The last weapon's levels counted on when judging whether SP is short for the route
 * (`routeScarce`): not a cap, but levels past it cost more than SP elsewhere.
 */
const LAST_LEVELS_COUNTED = 15;
/**
 * The level a weapon on the way is kept to, by default (`BuildOptions.maxLevel`, a soft cap: see
 * `BEYOND_CAP`): levels are earned
 * by fighting with the weapon, and more than a few on a weapon that is left behind is a grind.
 * Measured over the ten Balanced plans (2026-12-10) against the old cap of +15: +6 cost 1% more
 * ABS and 3% less effort, made the weapons 11–15% stronger in chapters 2 and 3, and combined almost
 * as well (41% of every set of them fitting the story with 30% grinding, against 42%); +7 and +5
 * cost 4% and 6% more ABS and combined worse (37%, 36%).
 */
export const MAX_WAY_LEVEL = 6;
/**
 * The cap is soft: a level past it on a weapon on the way is priced this many times its SP's ABS
 * when the levels are spread over the route (`levelTargets`), so SP is banked there only where
 * that is still the cheaper way; and in the last chapter a weapon short of what it needs levels
 * past it rather than the plan not finishing. Measured (2026-12-11) against the hard cap: over the
 * eleven Balanced plans 1% less ABS (536,284 → 530,937) and 2% less effort, Legend 18% cheaper,
 * 27% of their sets fitting the story against 26%; on late starts far cheaper (Legend from
 * chapter 5: 66,400 → 45,720 ABS; Supernova from 4: 82,827 → 62,224; Dark Cloud from 6: 83,360 →
 * 58,776), of which past the cap only when needed gave about half. 1.5 and 1.25: dearer (533,585
 * and 543,962 ABS).
 */
export const BEYOND_CAP = 2;
/** Gilda's weight against ABS when it costs nothing (`gildaFree`): only to break ties. */
const GILDA_FREE = 1e-4;

/**
 * A step's stat work is a small solve (HiGHS) of its levels, items and spheres together: the most
 * useful points within the chapter's budget for the least cost. (A greedy builder, a synth at a
 * time, was dropped on 2026-12-09: 15–20% more ABS on Island King.)
 */
export const STEPS = "a small solve of each step's levels, items and spheres together";

/**
 * Ways of levelling the weapons on the way: `usual`, to `LEVEL_CAP`, banking before a build-up
 * while SP is short for the route; `lookahead`, a first plan's levels moved onto the cheapest levels
 * of the route (as much SP, the least ABS), each weapon on the way taken to its level before its
 * build-up, as JungleJim banks SP on the cheap early weapons. `buildPlan` makes a `usual` plan and
 * then the `lookahead` one from it. (Tried on 2026-12-10 and dropped: `bank`, levelling past +4
 * while a level's SP costs no more than the last weapon's at +4; `pass` and `pass-unneeded`,
 * levelling only while SP is short; `lookahead` was the cheapest over the seven weapons.)
 */
export type Levelling = "usual" | "lookahead";

/** The most work one step's solve may do: branch-and-bound nodes and simplex iterations. */
export interface SolveLimit {
  nodes?: number;
  iterations?: number;
}
/**
 * The default `SolveLimit`, far above what a step takes (a few hundred iterations, a handful of
 * nodes): it only stops a solve that has gone astray, the same way on every machine.
 */
export const SOLVE_LIMIT: Required<SolveLimit> = { nodes: 10_000, iterations: 1_000_000 };

export interface BuildOptions {
  /**
   * The level a weapon on the way is kept to, a soft cap (default `MAX_WAY_LEVEL`; past it at
   * `BEYOND_CAP`; the last has no cap).
   */
  maxLevel?: number;
  /** The way of levelling (by default `lookahead`, from a `usual` plan first). */
  levelling?: Levelling;
  /** `lookahead`: the level each route weapon is taken to (from `levelTargets`). */
  levelTargets?: number[];
  /**
   * How the small solve is set up (`SolveSetup` in `variants.ts`, the variant's; by default
   * `SOLVE_SETUP`, set as a whole with `abilitiesFirst`). The abilities due go in before a
   * build-up, the solve keeping their SP back: better when many are still to place on a late start
   * (Island King from Sword of Zeus in chapter 7), worse otherwise.
   */
  abilitiesFirst?: boolean;
  /** The small solve only: the abilities due are chosen in the solve with the stat work. */
  solveAbilities?: boolean;
  /** The small solve only: SP on the last weapon is not charged for. */
  lastSpFree?: boolean;
  /**
   * The small solve only: on the last weapon, one sphere per solve, the next filled for what is
   * still missing (a solve otherwise fills every sphere it picks for the same shortfall). On Island
   * King (2026-12-09): C 44,984 → 43,712 ABS, A 44,344 → 44,528.
   */
  oneSphereLast?: boolean;
  route: string[];
  wanted: readonly AbilityId[];
  spBonus: number;
  /** The first chapter an ability's coin may be bought in (default: as soon as sold). */
  coinsFrom?: number;
  /**
   * The allies whose recruiting ends a shop's sale of an item are recruited late, so the item may
   * be bought to `LATE_RECRUIT_CHAPTER` (`soldIn`; default: never).
   */
  recruitLate?: boolean;
  /** The chapter the last weapon must be finished by (a start in a later chapter finishes in it). */
  finishBy?: number;
  /** The stats wanted on the last weapon, each at least, durability included (default: its maximum). */
  endStats?: Stats;
  /**
   * The held weapon's least strength at the end of each chapter but the last, as a share of its
   * own maximum stats (0 or undefined: none).
   */
  floor?: number;
  /**
   * The route schedule (`milestones` in `schedule.ts`): the weapon held at the end of each chapter
   * but the last is set up front, the first on the route good enough for the next chapter's
   * enemies, and the chapter reaches it and its Attack goal whatever the story has paid by then
   * (grinding there if it must); no rising cost. Without it, a weapon builds up only when it cannot
   * reach the goal at any level.
   */
  schedule?: boolean;
  /** Gilda held at the start, beyond what the story pays (default 0). */
  startGilda?: number;
  /** The bought items the plan may synth (default the everyday items). */
  items?: readonly ItemSet[];
  /**
   * Gilda costs nothing and is never short (Gilda max): of two ways of equal ABS the one with less
   * gilda is still taken.
   */
  gildaFree?: boolean;
  /**
   * The plan pays its ABS from outside the story from the start (grinding, `grind` in the result):
   * a plan in chapter 8 alone (Gilda max), where the story pays next to nothing.
   */
  grind?: boolean;
  /**
   * Of the plans made, keep the least ABS, then the least effort (Gilda max), not the least ABS
   * less the early bonus (`planScore`).
   */
  leastAbs?: boolean;
  /** The most work a step's solve may do (default `SOLVE_LIMIT`). */
  solveLimit?: SolveLimit;
  /** Called after each pass of the builder (`runsPerPlan` in all for a plan). */
  onRun?: () => void;
  /** The first chapter work can be done in (by default 2: the allies who add SP join then). */
  startChapter?: number;
  /**
   * Where the plan starts, when not at the beginning: a weapon of the route, held as it is when
   * built up into (its base stats, +0, its own SP and abilities), in this chapter. The plan then
   * spends only what the story pays from that chapter on.
   */
  start?: Start;
}

export interface Start {
  chapter: number;
  weaponId: string;
  /** The weapon as held, where it is not as built up into (+0, base stats, its own SP). */
  level?: number;
  /** Stats that differ from the weapon's base (each at most its maximum). */
  stats?: Partial<Stats>;
  /** SP held; by default the base SP and what the levels gave. */
  sp?: number;
  /** Every ability the weapon holds (by default its own). */
  abilities?: AbilityId[];
}

/** The weapon held at `start`: as built up into, then as the start says. */
export function startState(start: Start, spBonus: number): WeaponState {
  const w = getWeapon(start.weaponId);
  const fresh = freshState(w);
  const level = start.level ?? 0;
  const stats = { ...fresh.stats, ...start.stats };
  for (const k of DAMAGE_STAT_KEYS)
    if (stats[k] > w.maxStats[k])
      throw new Error(`${w.id}: ${k} ${stats[k]} is over its maximum ${w.maxStats[k]}`);
  return {
    ...fresh,
    level,
    stats,
    sp: start.sp ?? fresh.sp + level * (w.spPerLevel + allyBonus(w, spBonus)),
    abilities: start.abilities ? [...start.abilities] : fresh.abilities,
  };
}

/** The chapter a plan finishes by: `finishBy` (7), or the start's chapter when that is later (8). */
const finishByOf = (opts: BuildOptions) => Math.max(opts.finishBy ?? 7, opts.start?.chapter ?? 0);

/** One stage of work, with the chapter it is done in. */
export interface Step extends Stage {
  chapter: number;
  abs: number;
  gilda: number;
}

export interface BuildResult {
  /** The way of levelling the plan was built with. */
  levelling: Levelling;
  /** Built on the route schedule (`BuildOptions.schedule`). */
  schedule?: boolean;
  /** The share of each chapter's ABS pay the plan may spend. */
  level?: number;
  steps: Step[];
  /** The chapter the last weapon reached its goal with every wanted ability; undefined: never. */
  finished?: number;
  state: WeaponState;
  /** The weapon at the end of each chapter worked in. */
  ends: { chapter: number; state: WeaponState }[];
  /** ABS and gilda spent in each chapter (index = chapter). */
  spent: { abs: number; gilda: number }[];
  /** The simulator's verdict on the plan. */
  errors: string[];
  /** How the first weapon is had; undefined: held at the start. */
  acquire?: Acquire;
  start: Start;
  /**
   * ABS and gilda spent in the last chapter beyond what the story has paid by its end: grinding,
   * allowed there only when the plan cannot finish otherwise.
   */
  grind: { abs: number; gilda: number };
}

/** Step models solved so far (the runs of a plan meet the same steps often), by their LP text. */
const solved = new Map<string, Promise<LpSolution>>();
let solvedHits = 0;

/**
 * A step's model solved: with a work limit, not a time limit, so that every machine gets the same
 * plan (the time limit is only a safety net; a step solves in milliseconds), and a fixed seed. The
 * same model is solved once (the answer is the same each time).
 */
function solveStepModel(model: LpModel, limit: SolveLimit): Promise<LpSolution> {
  const key = `${limit.nodes ?? SOLVE_LIMIT.nodes}|${limit.iterations ?? SOLVE_LIMIT.iterations}\n${toLp(model)}`;
  const known = solved.get(key);
  if (known) {
    solvedHits++;
    return known;
  }
  if (solved.size >= 50_000) solved.clear();
  const sol = solveLp(model, {
    mipGap: 0,
    maxNodes: limit.nodes ?? SOLVE_LIMIT.nodes,
    maxIterations: limit.iterations ?? SOLVE_LIMIT.iterations,
    seed: 0,
    timeLimitSec: 60,
  });
  solved.set(key, sol);
  return sol;
}

/** A side weapon filled with items: as it is then, their gilda, and how many of each. */
interface Filled {
  aux: WeaponState;
  gilda: number;
  counts: ReadonlyMap<string, number>;
}
/** Fills found so far, by side weapon and what they were filled for (see `fill`). */
const fills = new WeakMap<SphereOption, Map<string, Filled>>();

/**
 * The most of each stat worth holding on route weapon `i`: what survives to the goal through every
 * later weapon's maximum (stats above a weapon's maximum are lost when built up into it).
 */
function usefulCaps(needs: Needs): Stats[] {
  const n = needs.weapons.length;
  return needs.weapons.map((w, i) => {
    const cap = { ...w.max };
    for (const k of DAMAGE_STAT_KEYS) {
      let bonus = 0;
      for (let j = i + 1; j < n; j++) {
        bonus += buildUpBonus(getWeapon(needs.weapons[j].weaponId).baseStats[k]);
        cap[k] = Math.min(cap[k], needs.weapons[j].max[k] - bonus);
      }
      cap[k] = Math.min(cap[k], needs.target[k] - bonus);
    }
    return cap;
  });
}

/**
 * Pay of each chapter (index = chapter) from `startChapter` on. Started in chapter 2, chapter 2's
 * includes chapter 1's (nothing is done in it); started later, a chapter pays only its own.
 */
function chapterPay(startChapter: number) {
  return storyTotals.abs.map((total, c) =>
    c < startChapter ? 0 : c === startChapter && c <= 2 ? total : total - storyTotals.abs[c - 1],
  );
}

/** What the story has paid before a plan starting in `chapter` (none when it starts in 2). */
const paidBefore = (chapter: number) =>
  chapter <= 2
    ? { abs: 0, gilda: 0 }
    : { abs: storyTotals.abs[chapter - 1], gilda: storyTotals.gilda[chapter - 1] };

interface Pick {
  use: SynthUse;
  sp: number;
  abs: number;
  gilda: number;
  gains: Partial<Stats>;
  /** Durability added. */
  du?: number;
  abilities: AbilityId[];
  sphere: boolean;
  /** A sphere's side weapon. */
  weaponId?: string;
  label: string;
}

/**
 * Builds the plan with the share `level` of each chapter's pay (see `BuildResult.level`). With
 * `grind`, the last chapter may spend any ABS and gilda (grinding) to finish.
 */
async function buildWith(
  needs: Needs,
  cat: Catalogue,
  opts: BuildOptions,
  level: number,
  grind = false,
): Promise<BuildResult> {
  const finishBy = finishByOf(opts);
  const route = needs.route;
  const last = route.length - 1;
  const startAt = opts.start ? route.indexOf(opts.start.weaponId) : 0;
  if (startAt < 0) throw new Error(`${opts.start!.weaponId} is not on the route`);
  // Held at the start, or bought (the first weapon, when the plan starts at the beginning).
  const acquire = opts.start
    ? undefined
    : acquisitionOptions(route[0])
        .filter((a) => a.kind !== "have")
        .sort(
          (a, b) => acquireChapter(a) - acquireChapter(b) || acquireGilda(a) - acquireGilda(b),
        )[0]!;
  const startChapter =
    opts.start?.chapter ?? Math.max(opts.startChapter ?? 2, acquireChapter(acquire!));
  const caps = usefulCaps(needs);
  const pay = chapterPay(startChapter);
  const before = paidBefore(startChapter);

  const initial = opts.start
    ? startState(opts.start, opts.spBonus)
    : freshState(getWeapon(route[startAt]));
  let state = initial;
  /** What each route weapon must reach: the next build-up's requirement, on the last the goal. */
  const requirements = route.map((_, i) =>
    i < last ? buildUpRequirements(getWeapon(route[i + 1])) : needs.target,
  );
  let at = startAt;
  let gildaSpent = acquireGilda(acquire);
  /** Gilda held at the start beyond what the story pays. */
  const startGilda = opts.startGilda ?? 0;
  const spent = Array.from({ length: 9 }, () => ({ abs: 0, gilda: 0 }));
  spent[startChapter].gilda += acquireGilda(acquire);
  const steps: Step[] = [];
  const ends: BuildResult["ends"] = [];
  const wayCap = opts.maxLevel ?? MAX_WAY_LEVEL;
  const targets = opts.levelTargets ?? route.map(() => Math.min(LEVEL_CAP, wayCap));
  let finished: number | undefined;

  /** The last weapon's durability goal: as asked, by default its maximum (99 on the final weapons). */
  const duGoal = needs.target.du;
  const done = () =>
    at === last &&
    DAMAGE_STAT_KEYS.every((k) => state.stats[k] >= needs.target[k]) &&
    state.stats.du >= duGoal &&
    opts.wanted.every((a) => state.abilities.includes(a));

  // Abilities the route brings itself need no sphere; one that comes later is not placed before
  // the last weapon bringing its opposite.
  // From a later start only the weapons from the start on count: the start weapon holds its own.
  const byRoute = new Set(
    needs.abilities
      .filter((a) => a.broughtBy && route.indexOf(a.broughtBy) >= startAt)
      .map((a) => a.ability),
  );
  const sphereFrom = new Map(
    needs.abilities.map((a) => [a.ability, a.sphereFrom ? route.indexOf(a.sphereFrom) : 0]),
  );

  const marks = opts.schedule ? milestones(route, startAt, startChapter, finishBy) : [];
  // With the abilities placed first (Balanced's setup), a plan within one chapter (a start in the
  // chapter it is finished by: Island King from Sword of Zeus in chapter 7) takes them in the solve
  // and pays for the last weapon's SP, as the setup before did: placed first and with free SP, the
  // abilities landed on the last weapon, which then levelled for their SP (55,064 ABS against
  // under 50,000; in the solve with free SP, 50,448). Gilda max's own setup is left as it is.
  const oneChapter = !opts.solveAbilities && startChapter >= finishBy;
  // Abilities chosen in the solve with the stat work, by the setup, in a plan within one chapter,
  // or when the schedule holds the last weapon before the last chapter (Flamingo's, from chapter 4
  // of 5): placed first, they all land on it, which must then level for their SP, where the solve
  // puts them on the weapon before its build-up (Flamingo 33,728 ABS against 22,416).
  const solveAbilities =
    !!opts.solveAbilities || oneChapter || marks.some((m) => m === route.length - 1);

  for (let c = startChapter; c <= finishBy && finished === undefined; c++) {
    const grinding = grind && c === finishBy;
    // Grinding in the last chapter pays for any number of spheres a step: the level caps leave a
    // late start too little SP otherwise.
    const stepCap = () => (grinding ? Infinity : sphereCap(c));
    // Never more than the story has paid by the end of the chapter (no grinding), but in the last
    // chapter when the plan cannot finish otherwise.
    const unspent = storyTotals.abs[c] - before.abs - spent.reduce((n, x) => n + x.abs, 0);
    let absLeft = grinding ? Infinity : Math.min(unspent, level * pay[c]);
    let step: Step | undefined;
    let spheresInStep = 0;
    const open = () => {
      if (!step) {
        step = {
          chapter: c,
          weaponId: route[at],
          levelTo: state.level,
          synths: [],
          abs: 0,
          gilda: 0,
        };
        steps.push(step);
      }
      return step;
    };
    // A level after a synth starts a new stage on the same weapon: the simulator levels a stage
    // before its synths, and a sphere's Attack depends on the weapon's Attack when it goes in.
    const close = () => {
      step = undefined;
    };
    const gildaLeft = () =>
      grinding || opts.gildaFree
        ? Infinity
        : storyTotals.gilda[c] + startGilda - before.gilda - gildaSpent;
    const weapon = () => getWeapon(route[at]);
    const stdCap = () => (at === last ? LAST_LEVEL_CAP : Math.min(LEVEL_CAP, wayCap));
    /** The highest level of the weapon held: the cap, or past it where the levels were spread so. */
    const topCap = () => (at === last ? LAST_LEVEL_CAP : Math.max(wayCap, targets[at]));
    /** SP held now is short of the next requirement at an item's 2 points per SP. */
    const spShortNow = () => {
      const s = shortfall();
      return !!s && state.sp * POINTS_PER_SP < statSum(s);
    };
    const levelCap = (): number => {
      if (at === last) return LAST_LEVEL_CAP;
      if (opts.levelling !== "lookahead") return Math.min(LEVEL_CAP, wayCap);
      return Math.min(topCap(), spShortNow() ? Math.max(LEVEL_CAP, targets[at]) : targets[at]);
    };
    // The next build-up's requirement guides the work whether or not its kills are met yet.
    // On the last weapon, the goal.
    const nextReq = () => requirements[at];

    /**
     * The floor set for the weapon now (undefined: none): while a chapter ends (`flooring`), the
     * share `opts.floor` of the held weapon's own maximum stats; the last chapter has the goal.
     */
    let flooring = false;
    /** The floor is the Attack goal alone (the schedule's milestone, reached at any cost). */
    let goalOnly = false;
    const floor = (): Stats | undefined => {
      if (!flooring || !(opts.floor || opts.schedule)) return undefined;
      const max = weapon().maxStats;
      const share = goalOnly ? 0 : (opts.floor ?? 0);
      const out = Object.fromEntries(
        DAMAGE_STAT_KEYS.map((k) => [k, Math.ceil(max[k] * share)]),
      ) as Stats;
      out.at = Math.max(out.at, Math.min(attackGoal(), max.at));
      return out;
    };
    /** The Attack the next chapter's enemies call for (0 without a floor or a schedule). */
    const attackGoal = () => (opts.floor || opts.schedule ? goalFor(route[at], c + 1) : 0);
    /**
     * Time for the next weapon: before the chapter's milestone with a schedule; otherwise the held
     * weapon cannot reach the Attack goal at any level.
     */
    const outgrown = () =>
      at < last && (opts.schedule ? at < (marks[c] ?? at) : weapon().maxStats.at < attackGoal());
    const short = (target: Stats | undefined) => {
      if (!target) return undefined;
      const out = Object.fromEntries(
        DAMAGE_STAT_KEYS.map((k) => [k, Math.max(0, target[k] - state.stats[k])]),
      ) as Stats;
      return DAMAGE_STAT_KEYS.some((k) => out[k] > 0) ? out : undefined;
    };
    /** What the next build-up (on the last weapon, the goal) still needs (undefined: nothing). */
    const shortfall = () => short(nextReq());
    /** What the work is for: the next requirement and, while a chapter ends, the floor. */
    const wanted = (): Stats | undefined => {
      const need = shortfall();
      const below = short(floor());
      if (!below) return need;
      if (!need) return below;
      return Object.fromEntries(
        DAMAGE_STAT_KEYS.map((k) => [k, Math.max(need[k], below[k])]),
      ) as Stats;
    };
    /** The next build-up can happen in this chapter: its kills are met. */
    const buildUpOpen = () => at < last && killChapter(route[at + 1]) <= c;
    /**
     * Useful points `gains` adds now: while the weapon is short of the next build-up, only what it
     * still needs; then what the floor still asks; otherwise whatever survives to the goal.
     */
    const value = (gains: Partial<Stats>) => {
      const want = wanted();
      let v = 0;
      for (const k of DAMAGE_STAT_KEYS) {
        const g = gains[k] ?? 0;
        if (g <= 0) continue;
        v += want ? Math.min(g, want[k]) : Math.min(g, Math.max(0, caps[at][k] - state.stats[k]));
      }
      return v;
    };
    /**
     * SP is short when what the weapon has and can still level for would not cover what the next
     * build-up needs at an item's 2 points per SP: then SP is priced `SCARCE_SP` times higher.
     */
    const spScarce = (using = 0) => {
      const short = shortfall();
      if (!short) return false;
      const w = weapon();
      const more =
        Math.max(0, stdCap() - state.level) * (w.spPerLevel + allyBonus(w, opts.spBonus));
      return (
        (state.sp + more - using) * POINTS_PER_SP < statSum(short) - value(gainsOf.get(using) ?? {})
      );
    };
    const gainsOf = new Map<number, Partial<Stats>>();
    /**
     * SP is short for the whole route when every level still to come (to each weapon's cap) and the
     * SP held would not cover the stat points still missing from the goal at an item's 2 a point.
     */
    const routeScarce = () => {
      let sp = state.sp;
      for (let j = at; j <= last; j++) {
        const w = getWeapon(route[j]);
        const cap = j === last ? LAST_LEVELS_COUNTED : Math.min(LEVEL_CAP, wayCap);
        sp +=
          Math.max(0, cap - (j === at ? state.level : 0)) *
          (w.spPerLevel + allyBonus(w, opts.spBonus));
      }
      let missing = 0;
      for (const k of DAMAGE_STAT_KEYS) {
        let bonus = 0;
        for (let j = at + 1; j <= last; j++)
          bonus += buildUpBonus(getWeapon(route[j]).baseStats[k]);
        missing += Math.max(0, needs.target[k] - bonus - state.stats[k]);
      }
      return sp * POINTS_PER_SP < missing;
    };
    const scoreOf = (p: Pick) =>
      value(p.gains) /
      (p.abs + p.gilda * lambda + p.sp * spPrice() * (spScarce() || routeScarce() ? SCARCE_SP : 1));
    // Gilda against ABS: what the story pays of each in the chapter (Gilda max: next to nothing).
    const lambda = opts.gildaFree
      ? GILDA_FREE
      : storyTotals.abs[c] / Math.max(1, storyTotals.gilda[c]);
    const spPrice = () => {
      const w = weapon();
      return (
        absForNextLevel(w.baseAbs, Math.min(state.level, levelCap())) /
        (w.spPerLevel + allyBonus(w, opts.spBonus))
      );
    };
    const costOf = (p: Pick) => p.abs + p.gilda * lambda + p.sp * spPrice();

    /** A point beyond the requirement: worth more the earlier the chapter (a bonus, not a cost). */
    const roomPrice = () =>
      POINT_PRICE * (1 + EARLY_ROOM * Math.max(0, (finishBy - c) / Math.max(1, finishBy - 2)));
    /**
     * A side weapon is filled past what the weapon needs now with points that last to the goal:
     * items in a sphere cost only gilda. Tried on Island King: the weight makes no difference.
     */
    const FILL_ROOM = 0.01;
    /**
     * The side weapon filled, an SP at a time, with the item that adds most to what the weapon
     * needs (never an item for Attack alone), within the gilda left.
     */
    const fill = (o: SphereOption, gildaFor: number): Filled => {
      const pool = items().filter((it) => it.name !== ATTACK_ITEM);
      const want = wanted();
      const room = DAMAGE_STAT_KEYS.map((k) => Math.max(0, caps[at][k] - state.stats[k]));
      const heldAt = state.stats.at;
      // The same side weapon filled for the same weapon, from the same items, is filled the same
      // way: remembered across the plan's runs. Filled with no gilda limit, it is also the fill
      // under any limit its gilda stays within (each item chosen was affordable when chosen, and
      // the best of all items is then the best of those affordable).
      const key = `${pool.map((it) => it.name).join()}|${want ? DAMAGE_STAT_KEYS.map((k) => want[k]).join() : "-"}|${room.join()}|${heldAt}`;
      let known = fills.get(o);
      if (!known) fills.set(o, (known = new Map()));
      let free = known.get(key);
      if (!free) known.set(key, (free = fillWith(o, pool, want, room, heldAt, Infinity)));
      return free.gilda <= gildaFor ? free : fillWith(o, pool, want, room, heldAt, gildaFor);
    };
    const fillWith = (
      o: SphereOption,
      pool: ItemDate[],
      want: Stats | undefined,
      room: number[],
      heldAt: number,
      gildaFor: number,
    ): Filled => {
      const side = getWeapon(o.aux.weaponId);
      let aux = o.aux;
      let gilda = 0;
      const counts = new Map<string, number>();
      // What side weapon `s` passes on (in fractions, to choose its items by; the real ones floor)
      // is worth: useful points (as `value` counts them) and, at `FILL_ROOM`, points that survive to
      // the goal; what depends on the weapon alone is worked out once (it doesn't change while a
      // side weapon is filled).
      const worth = (s: WeaponState) => {
        let v = 0;
        let r = 0;
        for (let i = 0; i < DAMAGE_STAT_KEYS.length; i++) {
          const k = DAMAGE_STAT_KEYS[i];
          const g = k === "at" ? attackTransfer(heldAt, s.stats.at) : SPECTRUMIZE_KEEP * s.stats[k];
          if (g <= 0) continue;
          v += want ? Math.min(g, want[k]) : Math.min(g, room[i]);
          r += Math.min(g, room[i]);
        }
        return v + FILL_ROOM * r;
      };
      for (let n = aux.sp; n > 0; n--) {
        const base = worth(aux);
        let best: ItemDate | undefined;
        let bestGain = 1e-9;
        let bestAux = aux;
        for (const it of pool) {
          if (gilda + it.price > gildaFor) continue;
          const next = synth(aux, side, it.gains, 1);
          const gain = worth(next) - base;
          if (
            gain > bestGain + 1e-9 ||
            (best && Math.abs(gain - bestGain) <= 1e-9 && it.price < best.price)
          )
            [best, bestGain, bestAux] = [it, gain, next];
        }
        if (!best) break;
        aux = bestAux;
        gilda += best.price;
        counts.set(best.name, (counts.get(best.name) ?? 0) + 1);
      }
      return { aux, gilda, counts };
    };
    /** A sphere for stats: one bringing no ability. */
    const statSphere = (o: SphereOption) => !o.aux.abilities.length;
    const spherePick = (o: SphereOption): Pick => {
      const filled = fill(o, gildaLeft() - o.template.gilda);
      const lastStage = o.template.recipe.stages.at(-1)!;
      const recipe = {
        ...o.template.recipe,
        stages: [
          ...o.template.recipe.stages.slice(0, -1),
          {
            ...lastStage,
            synths: [
              ...lastStage.synths,
              ...[...filled.counts].map(([name, count]) => ({
                kind: "item" as const,
                name,
                count,
              })),
            ],
          },
        ],
      };
      const sphere = sphereFromWeapon(filled.aux, state.stats.at);
      return {
        use: { kind: "sphere", recipe },
        sp: sphere.sp,
        abs: o.template.abs,
        gilda: o.template.gilda + filled.gilda,
        gains: sphere.gains,
        du: sphere.gains.du ?? 0,
        abilities: o.aux.level >= 5 ? [...o.aux.abilities] : [],
        sphere: true,
        weaponId: o.template.weaponId,
        label: `${getWeapon(o.template.weaponId).name} +${o.aux.level}`,
      };
    };
    /** Durability the last weapon still lacks. */
    const duShort = () => Math.max(0, duGoal - state.stats.du);
    const itemPick = (it: ItemDate & { du?: number }, count = 1): Pick => ({
      use: { kind: "item", name: it.name, count },
      sp: count,
      abs: 0,
      gilda: it.price * count,
      gains: Object.fromEntries(DAMAGE_STAT_KEYS.map((k) => [k, (it.gains[k] ?? 0) * count])),
      du: (it.du ?? 0) * count,
      abilities: [],
      sphere: false,
      label: it.name,
    });
    const fits = (p: Pick) =>
      p.sp <= state.sp &&
      p.abs <= absLeft + 1e-9 &&
      p.gilda <= gildaLeft() &&
      (!p.sphere || spheresInStep < stepCap());

    const apply = (p: Pick) => {
      const s = open();
      const w = weapon();
      state = synth(state, w, { ...p.gains, du: p.du ?? 0 }, p.sp, p.abilities);
      const lastUse = s.synths.at(-1);
      if (p.use.kind === "item" && lastUse?.kind === "item" && lastUse.name === p.use.name)
        lastUse.count += p.use.count;
      else s.synths.push(p.use);
      s.abs += p.abs;
      s.gilda += p.gilda;
      absLeft -= p.abs;
      gildaSpent += p.gilda;
      spent[c].abs += p.abs;
      spent[c].gilda += p.gilda;
      if (p.sphere) spheresInStep++;
    };
    /** One level, within the cap (`force`: the usual cap, whatever the way of levelling). */
    const levelOnce = (force = false, capTo?: number) => {
      const w = weapon();
      if (state.level >= (capTo ?? (force ? stdCap() : levelCap()))) return false;
      const abs = absForNextLevel(w.baseAbs, state.level);
      if (abs > absLeft + 1e-9) return false;
      if (step && step.synths.length) close();
      const s = open();
      state = levelUp(state, w, allyBonus(w, opts.spBonus));
      s.levelTo = state.level;
      s.abs += abs;
      absLeft -= abs;
      spent[c].abs += abs;
      return true;
    };
    /** Builds up when ready (`now`: without levelling for SP first). */
    const tryBuildUp = (now = false) => {
      if (!buildUpOpen()) return false;
      const target = getWeapon(route[at + 1]);
      if (!canBuildUp(state, weapon(), target, new Set(target.requiresKills))) return false;
      // Levels before a build-up are the cheapest SP there is, and SP carries over: while SP is
      // short for the route, level to the cap first as far as the chapter's budget allows.
      if (!now && opts.levelling === "lookahead" && state.level < targets[at] && levelOnce())
        return true;
      if (!now && routeScarce() && levelOnce()) return true;
      open();
      close();
      state = buildUp(state, target);
      at++;
      spheresInStep = 0;
      return true;
    };

    const items = () =>
      cat.items.filter((it) => it.chapter <= c && (it.name !== ATTACK_ITEM || at === last));
    /**
     * Items synthed straight onto the weapon: any on the last weapon; on a weapon before it only
     * to close a stat at most `LOOSE_POINTS` short of the next build-up's requirement (an item
     * passes 2 points for an SP; a sphere far more).
     */
    const looseItems = () => {
      if (at === last) return items();
      const short = shortfall();
      if (!short) return [];
      return items().filter((it) =>
        DAMAGE_STAT_KEYS.every((k) => !it.gains[k] || (short[k] > 0 && short[k] <= LOOSE_POINTS)),
      );
    };
    const bestItem = () => {
      let best: Pick | undefined;
      let score = 0;
      for (const it of looseItems()) {
        const p = itemPick(it);
        if (!fits(p)) continue;
        const sc = scoreOf(p);
        if (sc > score) [best, score] = [p, sc];
      }
      return best && { pick: best, score };
    };

    /** The wanted abilities due now that the weapon lacks, in the order they are placed. */
    const abilitiesDue = () =>
      opts.wanted
        .filter(
          (a) =>
            !state.abilities.includes(a) &&
            !byRoute.has(a) &&
            at >= (sphereFrom.get(a) ?? 0) &&
            ABILITY_SOURCES[a],
        )
        .sort((a, b) => Number(!FIRST.includes(a)) - Number(!FIRST.includes(b)));

    /**
     * The ability's coin, when one may be bought now: a plan started in chapter 8 may buy any coin
     * on sale then; otherwise only the coins sold before chapter 8 that stand in for a sphere
     * (`ABILITY_SOURCES`), from chapter `coinsFrom` on. A coin sold only until an ally is recruited
     * (Dark and Indestructible Coins, until Donny) only with `recruitLate`, to chapter 4 (`soldIn`).
     */
    const coinPick = (a: AbilityId): Pick | undefined => {
      if (c < (opts.coinsFrom ?? 0)) return undefined;
      const name = ABILITY_SOURCES[a]!.coin ?? (startChapter >= 8 ? coinFor(a)?.name : undefined);
      const coin = name ? synthSourceByName.get(name) : undefined;
      if (!coin || !soldIn(coin, c, opts.recruitLate) || coin.price === undefined) return undefined;
      return {
        use: { kind: "item", name: coin.name, count: 1 },
        sp: 1,
        abs: 0,
        gilda: coin.price,
        gains: {},
        abilities: [a],
        sphere: false,
        label: coin.name,
      };
    };

    /** The least SP the ability's sphere or coin takes (made by chapter `c`). */
    const abilitySp = (a: AbilityId) => {
      const src = ABILITY_SOURCES[a]!;
      if (coinPick(a)) return 1;
      const sp = cat.spheres
        .filter((o) => o.template.weaponId === src.sphere && o.made <= c && o.aux.level >= 5)
        .map((o) => o.aux.level);
      return sp.length ? Math.min(...sp) : 0;
    };

    /** Every sphere and coin that can bring the ability now (spheres made for the weapon now). */
    const abilityPicks = (a: AbilityId): Pick[] => {
      const src = ABILITY_SOURCES[a]!;
      const out = cat.spheres
        .filter((o) => o.template.weaponId === src.sphere && o.made <= c)
        .map(spherePick)
        .filter((p) => p.abilities.includes(a) && p.gilda <= gildaLeft());
      const coin = coinPick(a);
      if (coin) out.push(coin);
      return out;
    };

    /** The ability's sphere (or coin) that can go in now, if any. */
    const abilityPick = (a: AbilityId): Pick | undefined => {
      const src = ABILITY_SOURCES[a]!;
      const spheres = cat.spheres
        .filter((o) => o.template.weaponId === src.sphere && o.made <= c)
        .map(spherePick)
        .filter((p) => p.abilities.includes(a) && fits(p))
        .sort((x, y) => scoreOf(y) - scoreOf(x) || costOf(x) - costOf(y));
      const sphere = spheres[0];
      const coin = coinPick(a);
      const coinFits = coin && fits(coin) ? coin : undefined;
      if (!sphere) return coinFits;
      if (!coinFits) return sphere;
      // A coin only where the step needs no sphere for stats: the sphere is taken when its stats
      // are worth their cost as much as the best item's.
      const item = bestItem();
      return !item || scoreOf(sphere) >= item.score ? sphere : coinFits;
    };

    /**
     * The step's stat work in one small solve: how far to level, how many of each item and which
     * spheres, for the most useful points (as `value` counts them) within the chapter's ABS, the
     * gilda left and the step's spheres, then the least cost (SP priced as the greedy prices it).
     * Applied in the order the simulator takes them: levels, then spheres, then items. False when
     * it finds nothing worth doing.
     */
    const solveStep = async () => {
      const want = wanted();
      const target = Object.fromEntries(
        DAMAGE_STAT_KEYS.map((k) => [
          k,
          want ? want[k] : Math.max(0, caps[at][k] - state.stats[k]),
        ]),
      ) as Stats;
      // With the next requirement still to meet: the points beyond it that last to the goal, at a
      // price (a sphere filled past the requirement is worth its fill).
      const room = Object.fromEntries(
        DAMAGE_STAT_KEYS.map((k) => [
          k,
          shortfall() ? Math.max(0, caps[at][k] - state.stats[k] - target[k]) : 0,
        ]),
      ) as Stats;
      // The abilities due and the spheres and coins that can bring them now.
      const dueNow = solveAbilities
        ? abilitiesDue()
            .map((a) => ({ a, picks: abilityPicks(a) }))
            .filter((d) => d.picks.length)
        : [];
      // (On the last weapon durability short of the goal is work too: items and spheres bring it.)
      if (statSum(target) <= 0 && !dueNow.length && !(at === last && duShort() > 0)) return false;
      const w = weapon();
      // Levels: the ABS, SP and Attack of each level the weapon could reach in this step.
      const levels: { level: number; abs: number; sp: number; at: number }[] = [
        { level: state.level, abs: 0, sp: 0, at: 0 },
      ];
      for (let s = state, abs = 0; s.level < levelCap();) {
        abs += absForNextLevel(w.baseAbs, s.level);
        if (abs > absLeft + 1e-9) break;
        s = levelUp(s, w, allyBonus(w, opts.spBonus));
        levels.push({
          level: s.level,
          abs,
          sp: s.sp - state.sp,
          at: s.stats.at - state.stats.at,
        });
      }
      const itemPool: (ItemDate & { du?: number })[] = [
        ...looseItems(),
        ...(at === last && duShort() > 0 ? [DU_ITEM] : []),
      ].filter((it) => it.chapter <= c && it.price <= gildaLeft());
      const sphereRoom = stepCap() - spheresInStep;
      const spheres =
        sphereRoom > 0
          ? cat.spheres
              .filter((o) => o.made <= c && statSphere(o))
              .map((o) => ({ o, p: spherePick(o) }))
              .filter(
                ({ p }) => p.abs <= absLeft + 1e-9 && p.gilda <= gildaLeft() && value(p.gains) > 0,
              )
              .sort((x, y) => scoreOf(y.p) - scoreOf(x.p))
              .slice(0, 40)
          : [];
      // SP is charged as the greedy prices it (what later levels would cost), but on the last
      // weapon with `lastSpFree`: no later weapon needs it, and the levels' ABS is in the solve.
      const sp =
        opts.lastSpFree && at === last && c >= finishBy && !oneChapter
          ? 0
          : spPrice() * (spScarce() || routeScarce() ? SCARCE_SP : 1);
      const big = 1e5;
      const objective = new Map<string, number>();
      const rows: LpRow[] = [];
      const integers: string[] = [];
      const upper = new Map<string, number>();
      const one = new Map<string, number>();
      const spRow = new Map<string, number>();
      const absRow = new Map<string, number>();
      const gildaRow = new Map<string, number>();
      const sphereRow = new Map<string, number>();
      const statRows = new Map(DAMAGE_STAT_KEYS.map((k) => [k, new Map<string, number>()]));
      // The last weapon's durability, to its maximum, like a requirement: levels (+1 each), items
      // and spheres bring it.
      const duRow = new Map<string, number>();
      const duNeed = at === last ? duShort() : 0;
      levels.forEach((l, i) => {
        const v = `z${i}`;
        integers.push(v);
        upper.set(v, 1);
        one.set(v, 1);
        spRow.set(v, -l.sp);
        absRow.set(v, l.abs);
        objective.set(v, l.abs);
        if (l.at) statRows.get("at")!.set(v, -l.at);
        if (duNeed && l.level > state.level) duRow.set(v, -(l.level - state.level));
      });
      itemPool.forEach((it, i) => {
        const v = `n${i}`;
        integers.push(v);
        spRow.set(v, 1);
        gildaRow.set(v, it.price);
        objective.set(v, it.price * lambda + sp);
        for (const k of DAMAGE_STAT_KEYS) if (it.gains[k]) statRows.get(k)!.set(v, -it.gains[k]!);
        if (duNeed && it.du) duRow.set(v, -it.du);
      });
      spheres.forEach(({ p }, i) => {
        const v = `s${i}`;
        integers.push(v);
        spRow.set(v, p.sp);
        absRow.set(v, p.abs);
        gildaRow.set(v, p.gilda);
        sphereRow.set(v, 1);
        objective.set(v, p.abs + p.gilda * lambda + p.sp * sp);
        for (const k of DAMAGE_STAT_KEYS) if (p.gains[k]) statRows.get(k)!.set(v, -p.gains[k]!);
        if (duNeed && p.du) duRow.set(v, -p.du);
      });
      for (const k of DAMAGE_STAT_KEYS) {
        if (target[k] <= 0 && room[k] <= 0) continue;
        if (target[k] > 0) {
          const v = `u_${k}`;
          upper.set(v, target[k]);
          // The next requirement (or the goal) at any cost; a floor's or the room's points at a
          // price.
          objective.set(v, shortfall() || floor() ? -big : -POINT_PRICE);
          statRows.get(k)!.set(v, 1);
        }
        if (room[k] > 0) {
          const v = `r_${k}`;
          upper.set(v, room[k]);
          objective.set(v, -roomPrice());
          statRows.get(k)!.set(v, 1);
        }
        rows.push({ name: `stat_${k}`, coeffs: statRows.get(k)!, max: 0 });
      }
      // Each ability due from one of its sources at most, placed whenever the step can afford it
      // (worth more than any stat point); its sphere's stats count with the rest.
      dueNow.forEach(({ picks }, d) => {
        const row = new Map<string, number>();
        picks.forEach((p, i) => {
          const v = `a${d}_${i}`;
          integers.push(v);
          upper.set(v, 1);
          row.set(v, 1);
          spRow.set(v, p.sp);
          absRow.set(v, p.abs);
          gildaRow.set(v, p.gilda);
          if (p.sphere) sphereRow.set(v, 1);
          objective.set(v, p.abs + p.gilda * lambda + p.sp * sp - big * 100);
          for (const k of DAMAGE_STAT_KEYS)
            if (p.gains[k] && (target[k] > 0 || room[k] > 0)) statRows.get(k)!.set(v, -p.gains[k]!);
        });
        rows.push({ name: `ab${d}`, coeffs: row, max: 1 });
      });
      if (duNeed) {
        upper.set("u_du", duNeed);
        objective.set("u_du", -big);
        duRow.set("u_du", 1);
        rows.push({ name: "du", coeffs: duRow, max: 0 });
      }
      rows.push({ name: "one", coeffs: one, min: 1, max: 1 });
      // The SP the abilities due now take (their cheapest source each) is kept back for them: the
      // solve's levels pay for it, rather than a level of its own for each ability later.
      const reserve = opts.abilitiesFirst
        ? abilitiesDue().reduce((n, a) => n + abilitySp(a), 0)
        : 0;
      rows.push({ name: "sp", coeffs: spRow, max: state.sp - reserve });
      if (Number.isFinite(absLeft)) rows.push({ name: "abs", coeffs: absRow, max: absLeft });
      if (Number.isFinite(gildaLeft()))
        rows.push({ name: "gilda", coeffs: gildaRow, max: gildaLeft() });
      if (Number.isFinite(sphereRoom))
        rows.push({ name: "spheres", coeffs: sphereRow, max: sphereRoom });
      const sol = await solveStepModel(
        { objective, rows, integers, upper },
        opts.solveLimit ?? SOLVE_LIMIT,
      );
      if (sol.status !== "optimal" && sol.status !== "timedout") return false;
      const val = (v: string) => Math.round(sol.values.get(v) ?? 0);
      const before = statSum(state.stats) + state.level + state.abilities.length + state.stats.du;
      // Levels first: the simulator levels a stage before its synths.
      const to = levels.find((_, i) => val(`z${i}`) === 1)?.level ?? state.level;
      while (state.level < to && levelOnce());
      // Abilities, then spheres (made again for the weapon's Attack now), then items.
      dueNow.forEach(({ a, picks }, d) => {
        const i = picks.findIndex((_, i) => val(`a${d}_${i}`) === 1);
        if (i < 0) return;
        const p = picks[i].sphere
          ? abilityPicks(a).find((q) => q.label === picks[i].label)
          : picks[i];
        if (p && fits(p)) apply(p);
      });
      // On the last weapon with `oneSphereLast`: one sphere, and the next solve fills the others
      // for what is still missing.
      let oneDone = false;
      const oneAtATime = !!opts.oneSphereLast && at === last;
      spheres.forEach(({ o }, i) => {
        for (let n = val(`s${i}`); n > 0; n--) {
          if (oneAtATime && oneDone) return;
          const p = spherePick(o);
          if (fits(p) && value(p.gains) > 0) {
            apply(p);
            oneDone = true;
          }
        }
      });
      if (oneAtATime && oneDone) return true;
      itemPool.forEach((it, i) => {
        const n = Math.min(val(`n${i}`), state.sp);
        if (n <= 0) return;
        const p = itemPick(it, n);
        if (fits(p)) apply(p);
      });
      return statSum(state.stats) + state.level + state.abilities.length + state.stats.du > before;
    };

    for (let guard = 0; guard < 10000; guard++) {
      if (done()) {
        finished = c;
        // Built up into the target with nothing left to do on it: a step of its own all the same,
        // so the plan ends on the target (a stage is the build-up into its weapon).
        if (steps.at(-1)?.weaponId !== route[at]) {
          close();
          open();
        }
        break;
      }
      // Abilities first: the small solve keeps SP back for the abilities due, and they go in
      // before the build-up.
      const solving = !!opts.abilitiesFirst;
      if (!solving && tryBuildUp()) continue;
      // Abilities first, levelling for their SP where needed.
      let placed = false;
      for (const a of solveAbilities ? [] : abilitiesDue()) {
        const p = abilityPick(a);
        // An ability waits while its SP is needed for the next build-up.
        gainsOf.clear();
        if (p) gainsOf.set(p.sp, p.gains);
        if (p && !spScarce(p.sp)) {
          apply(p);
          placed = true;
          break;
        }
      }
      if (placed) continue;
      if (solving && tryBuildUp()) continue;
      if (await solveStep()) continue;
      // Nothing to synth: level for SP (and Attack), as long as the weapon still has room.
      const room =
        DAMAGE_STAT_KEYS.some((k) => state.stats[k] < caps[at][k]) ||
        (at === last && duShort() > 0);
      if (room && levelOnce()) continue;
      // Short of the next requirement, whatever the way of levelling's cap: level for it.
      const capped = opts.levelling === "lookahead";
      if (capped && shortfall() && levelOnce(true)) continue;
      // An ability waiting for SP: level for it.
      if (abilitiesDue().length && levelOnce(capped)) continue;
      // In the last chapter, short of what it needs with nothing else to do: past the cap.
      if (
        c === finishBy &&
        (shortfall() || abilitiesDue().length) &&
        levelOnce(false, GAME_MAX_LEVEL)
      )
        continue;
      break;
    }
    // Rising: the chapter spends at least its floor, on stats where they are worth it, otherwise
    // on levels of the weapon held (the SP is carried on).
    if (finished === undefined && c < finishBy && !opts.schedule) {
      const want = risingFloor(spent, c, startChapter);
      for (let guard = 0; guard < 1000 && spent[c].abs < want; guard++) {
        if (await solveStep()) continue;
        if (!levelOnce(false, topCap())) break;
      }
    }
    // The floor: the held weapon leaves the chapter with at least `opts.floor` of its own
    // maximum, spending past the chapter's share where it must (never past what the story has
    // paid).
    // The schedule's milestone first: the weapon it names, with the Attack goal, whatever the story
    // has paid (grinding in this chapter if it must).
    if (finished === undefined && c < finishBy && opts.schedule) {
      flooring = true;
      goalOnly = true;
      const kept = absLeft;
      absLeft = Infinity;
      for (let guard = 0; guard < 1000 && (outgrown() || short(floor())); guard++) {
        if (outgrown()) {
          if (tryBuildUp(true) || (await solveStep()) || levelOnce(true, topCap())) continue;
          break;
        }
        if ((await solveStep()) || levelOnce(false, topCap())) continue;
        break;
      }
      absLeft = Math.min(kept, unspent - spent[c].abs);
      goalOnly = false;
      flooring = false;
    }
    if (finished === undefined && c < finishBy && opts.floor) {
      flooring = true;
      absLeft = Math.max(absLeft, unspent - spent[c].abs);
      for (let guard = 0; guard < 1000 && (short(floor()) || outgrown()); guard++) {
        if (outgrown() && tryBuildUp(true)) continue;
        if (!short(floor())) break;
        if (await solveStep()) continue;
        if (!levelOnce(false, topCap())) break;
      }
      flooring = false;
    }
    ends.push({ chapter: c, state });
  }

  const stages: Stage[] = steps.map(({ weaponId, levelTo, synths }) => ({
    weaponId,
    levelTo,
    synths,
  }));
  const sim = simulatePlan(initial, { stages }, { spBonus: opts.spBonus });
  const total = spent.reduce((n, x) => ({ abs: n.abs + x.abs, gilda: n.gilda + x.gilda }), {
    abs: 0,
    gilda: 0,
  });
  return {
    levelling: opts.levelling ?? "usual",
    ...(opts.schedule ? { schedule: true } : {}),
    level,
    steps,
    finished,
    state,
    ends,
    spent,
    errors: sim.errors,
    acquire,
    start: opts.start ?? { chapter: startChapter, weaponId: route[startAt] },
    grind: {
      abs: Math.max(0, total.abs - (storyTotals.abs[finishBy] - before.abs)),
      gilda: Math.max(
        0,
        total.gilda - (storyTotals.gilda[finishBy] + (opts.startGilda ?? 0) - before.gilda),
      ),
    },
  };
}

/**
 * Passes of the builder for one plan, as `buildPlan` makes it: a first plan with the usual
 * levelling and then the plan with its levels looked ahead (one, when the levelling is given).
 */
export const runsPerPlan = (opts: BuildOptions) =>
  (opts.levelling ?? "lookahead") === "lookahead" && !opts.levelTargets
    ? (1 + LOOKAHEAD_PASSES) * (withoutStartGilda(opts) ? 2 : 1)
    : 1;

/**
 * Gilda held at the start is also planned without (`buildPlan`): a plan that fits the story's
 * gilda alone fits with more, but the builder, chapter by chapter, can spend the extra on early
 * points that cost it more later. Island King on crystals alone from the beginning (2026-12-21):
 * 42,736 ABS with none, 43,248 with 1,000, 44,616 with 5,000 and 44,720 with 20,000, its score
 * worse with each (27,184 with none, 28,648 with 20,000).
 */
const withoutStartGilda = (opts: BuildOptions) => !!opts.startGilda && !opts.gildaFree;

/** The plan spent some of the gilda held at the start: more by a chapter's end than the story paid. */
function usedStartGilda(r: BuildResult): boolean {
  const before = paidBefore(r.start.chapter);
  let spent = 0;
  for (let c = r.start.chapter; c < r.spent.length; c++) {
    spent += r.spent[c].gilda;
    if (spent > storyTotals.gilda[c] - before.gilda) return true;
  }
  return false;
}

/** A plan that finishes by its chapter first, then the lower `planScore`. */
function betterPlan(
  a: BuildResult,
  b: BuildResult | undefined,
  opts: BuildOptions & { wanted: readonly AbilityId[] },
): boolean {
  if (!b) return true;
  const okA = a.finished !== undefined && a.finished <= finishByOf(opts);
  const okB = b.finished !== undefined && b.finished <= finishByOf(opts);
  return (okA && !okB) || (okA === okB && planScore(a, opts) < planScore(b, opts));
}

/**
 * `lookahead` passes: each spreads the levels of the plan before it (the `usual` plan's first)
 * over the cheapest levels of the route, and the best of them by `planScore` is kept (one that
 * finishes in time before one that does not). One pass trusts the `usual` plan's levels, which
 * can be a poor guide: Supernova from Bell Trigger +3 held with no SP in chapter 4, whose `usual`
 * plan got by with Supernova +10, was spread to Supernova +5 and then had to level it to +17 at
 * about 550 ABS a SP (81,221 ABS; a fresh Bell Trigger +0: 70,018). Measured (2026-12-13), two
 * passes against one: that start 73,073; over the eleven Balanced plans none dearer, Legend 48,080
 * → 46,200, Last Resort 35,879 → 35,279, Five-Star Armlet 64,192 → 63,744; over the Gilda max
 * plans none dearer, five 0.4–5.7% less ABS. Three passes: the same plans as two.
 */
export const LOOKAHEAD_PASSES = 2;

/** The `usual` plan, then the `lookahead` passes on it; the best of the passes. */
async function lookaheadPasses(
  opts: BuildOptions & { wanted: readonly AbilityId[] },
): Promise<BuildResult & { needs: Needs }> {
  const first = await buildPlan({ ...opts, levelling: "usual" });
  let from: BuildResult & { needs: Needs } = first;
  let best: (BuildResult & { needs: Needs }) | undefined;
  for (let i = 0; i < LOOKAHEAD_PASSES; i++) {
    const r = await buildPlan({
      ...opts,
      levelling: "lookahead",
      levelTargets: levelTargets(
        from,
        opts.route,
        opts.spBonus,
        opts.maxLevel ?? MAX_WAY_LEVEL,
        opts.start,
      ),
    });
    if (betterPlan(r, best, opts)) best = r;
    from = r;
  }
  return best!;
}

/**
 * The plan: the smallest share of each chapter's pay (to 1%) with which it finishes by
 * `finishBy`. A plan that cannot finish by then on what the story pays grinds in the last chapter
 * (with all of each chapter's pay before it).
 */
export async function buildPlan(given: BuildOptions): Promise<BuildResult & { needs: Needs }> {
  // The step solve's setup, unless given (`SOLVE_SETUP`, both variants').
  const opts = given.abilitiesFirst === undefined ? { ...SOLVE_SETUP, ...given } : given;
  const levelling = opts.levelling ?? "lookahead";
  if (levelling === "lookahead" && !opts.levelTargets) {
    const withGilda = await lookaheadPasses(opts);
    if (!withoutStartGilda(opts)) return withGilda;
    const { startGilda, ...rest } = opts;
    if (!usedStartGilda(withGilda)) {
      // Planned without, it would be the same plan: its runs are counted as done.
      for (let i = 0; i < runsPerPlan(rest); i++) opts.onRun?.();
      return withGilda;
    }
    const without = await lookaheadPasses(rest);
    if (!betterPlan(without, withGilda, opts)) return withGilda;
    // Its gilda beyond the story's, against the story's and the gilda held.
    const grind = { ...without.grind, gilda: Math.max(0, without.grind.gilda - startGilda!) };
    return { ...without, grind };
  }
  const r = await buildOne(opts);
  opts.onRun?.();
  log.info("{target}, {levelling}: finished in chapter {finished}, score {score}", {
    target: opts.route.at(-1),
    levelling,
    finished: r.finished,
    score: planScore(r, opts),
  });
  log.debug("step models: {distinct} solved, {hits} met again", {
    distinct: solved.size,
    hits: solvedHits,
  });
  return r;
}

async function buildOne(opts: BuildOptions): Promise<BuildResult & { needs: Needs }> {
  const needs = routeNeeds(opts.route, opts.wanted, {
    startChapter: opts.start?.chapter ?? opts.startChapter,
    ...(opts.endStats ? { target: opts.endStats } : {}),
  });
  const cat = await catalogue(opts.spBonus, opts.wanted, opts.items);
  const finishBy = finishByOf(opts);
  const ok = (r: BuildResult) => r.finished !== undefined && r.finished <= finishBy;
  const top = 1;
  let lo = 0;
  let hi = 100;
  if (opts.grind) return { ...(await buildWith(needs, cat, opts, top, true)), needs };
  let best = await buildWith(needs, cat, opts, top);
  if (!ok(best)) return { ...(await buildWith(needs, cat, opts, top, true)), needs };
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const r = await buildWith(needs, cat, opts, (top * mid) / 100);
    log.debug("share {share}%: finished in chapter {finished}", {
      share: mid,
      finished: r.finished,
    });
    if (ok(r)) [hi, best] = [mid, r];
    else lo = mid;
  }
  // A little more than the least share can make the weapon stronger earlier: kept when its
  // early bonus is worth more than the ABS it costs (`planScore`).
  for (const more of SHARE_STEPS) {
    if (hi + more > 100) break;
    const r = await buildWith(needs, cat, opts, (top * (hi + more)) / 100);
    if (ok(r) && planScore(r, opts) < planScore(best, opts)) best = r;
  }
  return { ...best, needs };
}

/**
 * What a plan costs, less a bonus for being strong early (2026-12-09, asked for as a bonus, not a
 * penalty): `EARLY_POINT` ABS for each stat point held at the end of chapters 2 to 6, and
 * `EARLY_ABILITY` ABS for each chapter a wanted ability arrives before the last. With `leastAbs`
 * the ABS alone, the effort (each chapter's ABS in floors' worth of it) breaking ties.
 */
function planScore(
  r: BuildResult,
  opts: { wanted: readonly AbilityId[]; leastAbs?: boolean },
): number {
  const wanted = opts.wanted;
  const abs = r.spent.reduce((n, x) => n + x.abs, 0);
  if (opts.leastAbs)
    return abs + 1e-3 * r.spent.reduce((n, x, c) => n + x.abs / (ABS_PER_FLOOR[c] || 1), 0);
  let bonus = 0;
  for (const e of r.ends) if (e.chapter <= 6) bonus += EARLY_POINT * statSum(e.state.stats);
  const last = r.ends.at(-1)?.chapter ?? 7;
  for (const a of wanted) {
    const first = r.ends.find((e) => e.state.abilities.includes(a))?.chapter;
    if (first !== undefined) bonus += EARLY_ABILITY * Math.max(0, last - first);
  }
  return abs - bonus;
}

const statSum = (s: Stats) => DAMAGE_STAT_KEYS.reduce((n, k: DamageStatKey) => n + s[k], 0);

/** SP a level of `id` gives. */
const spPerLevelOf = (id: string, spBonus: number) => {
  const w = getWeapon(id);
  return w.spPerLevel + allyBonus(w, spBonus);
};
/** ABS a SP costs on `id` levelling from `level`. */
const spPriceAt = (id: string, level: number, spBonus: number) =>
  absForNextLevel(getWeapon(id).baseAbs, level) / spPerLevelOf(id, spBonus);

/**
 * `lookahead`: the SP a plan's levels gave, on the cheapest levels of the route instead (each
 * weapon's levels get dearer, so the cheapest next level each time). A held start weapon's levels
 * are done: they give no SP and are not offered again, so its levels count from where it is held.
 */
export function levelTargets(
  r: { steps: BuildResult["steps"] },
  route: string[],
  spBonus: number,
  maxLevel: number,
  start?: { weaponId: string; level?: number },
): number[] {
  const held = (id: string) => (start && start.weaponId === id ? (start.level ?? 0) : 0);
  const reached = new Map<string, number>();
  for (const s of r.steps)
    reached.set(s.weaponId, Math.max(reached.get(s.weaponId) ?? 0, s.levelTo ?? 0));
  let sp = route.reduce(
    (n, id) => n + Math.max(0, (reached.get(id) ?? 0) - held(id)) * spPerLevelOf(id, spBonus),
    0,
  );
  const out = route.map(held);
  const last = route.length - 1;
  // Past the cap on the way, a level is dearer (`BEYOND_CAP`).
  const price = (j: number) =>
    spPriceAt(route[j], out[j], spBonus) * (j < last && out[j] >= maxLevel ? BEYOND_CAP : 1);
  while (sp > 0) {
    let best = -1;
    for (let j = 0; j < route.length; j++)
      if (out[j] < LAST_LEVEL_CAP && (best < 0 || price(j) < price(best))) best = j;
    if (best < 0) break;
    out[best]++;
    sp -= spPerLevelOf(route[best], spBonus);
  }
  return out;
}

/**
 * `rising`: the least ABS chapter `c` spends: what the chapter before spent; chapter 6, a short
 * chapter just before 7, at least chapter 4's and three quarters of chapter 5's.
 */
export function risingFloor(spent: { abs: number }[], c: number, startChapter: number): number {
  if (c <= startChapter) return 0;
  if (c === 6) return Math.max(spent[4]?.abs ?? 0, 0.75 * (spent[5]?.abs ?? 0));
  if (c === 7) return Math.max(spent[5]?.abs ?? 0, spent[6]?.abs ?? 0);
  return spent[c - 1]?.abs ?? 0;
}

/** Every chapter of the plan, but its first, spends at least its `risingFloor`. */
export function rises(r: BuildResult): boolean {
  const first = r.ends[0]?.chapter ?? 2;
  return r.ends.every(
    ({ chapter: c }) => c === first || r.spent[c].abs + 1 >= risingFloor(r.spent, c, first),
  );
}
