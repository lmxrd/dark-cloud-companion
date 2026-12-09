// Stage optimiser: given a build-up chain, picks level-ups, synth items and sphere weapons that
// satisfy every build-up requirement at minimum cost, as a mixed-integer linear program (HiGHS).
//
// Model (per stage j, weapon w_j, stat k):
//   e[j][k]  = effective stat at the end of stage j (only ever feeds ≥ constraints, so "≤ growth" is safe)
//   e[j][k] ≤ e[j-1][k] + X[j][k] + Σ item gains + Σ sphere gains + level-up At        (growth)
//   e[j][k] ≤ cap(w_j, k)                                                              (weapon cap)
//   e[j][k] ≥ requirement of the next weapon                                           (build-up gate)
//   Σ SP gained from levelling (cumulative) ≥ Σ SP spent on items/spheres (cumulative)
// With `progression`, each stage is also given a chapter (binary z[j][c], never earlier than the
// stage before): it may only use items and spheres available by then, and the ABS and gilda spent up
// to and including it must stay within what the story has paid by the end of that chapter (plus an
// allowance to grind). Later chapters cost a little, so stages happen as early as the story allows.
// ABS for levelling is the exact convex cost curve, linearised with secants (tight at integers).
import { STAT_KEYS, type AbilityId, type StatKey, type Stats } from "@/lib/schemas";
import {
  absBetween,
  buildUpBonus,
  buildUpRequirements,
  SPECTRUMIZE_KEEP,
  type WeaponState,
} from "@/lib/weapons/mechanics";
import { packFills } from "./fills";
import { solveLp, type LpModel, type LpRow, type SolveStats } from "./highs";
import { allyBonus, getWeapon, type SynthSource } from "./sources";
import type { Plan, Recipe, Stage, SynthUse } from "./types";

export type Objective = "abs" | "gilda" | "steps";

/**
 * The stat floor's target and minimum (shares of the weapon's maximum) for the weapon at position
 * `at` of `n` in the chain: flat, or rising along the chain with `risingFloor`.
 */
export function floorShares(
  p: {
    statFloor?: number;
    minStatFloor?: number;
    risingFloor?: { from: number; to: number; gap: number };
  },
  at: number,
  n: number,
): { target: number; min: number } {
  if (!p.risingFloor) return { target: p.statFloor ?? 0, min: p.minStatFloor ?? 0 };
  const { from, to, gap } = p.risingFloor;
  const target = at >= n - 1 ? to : from + ((to - from) * at) / Math.max(1, n - 2);
  return { target, min: Math.max(0, target - gap) };
}

/**
 * The cost of an item synthed straight onto the main weapon at stage `j` of `n`: `full` for the first
 * half of the stages, then falling evenly to `last` on the last stage.
 */
export function mainItemCostAt(j: number, n: number, full: number, last: number): number {
  if (n <= 1) return full;
  const p = j / (n - 1);
  return p <= 0.5 ? full : last + (full - last) * ((1 - p) / 0.5);
}

export interface Template {
  id: string;
  recipe: Recipe;
  /** Final weapon of the recipe and the level it is spectrumized at (= SP cost on the receiving weapon). */
  weaponId: string;
  level: number;
  /** Stat gains for the receiving weapon (At assumes the receiver's At is not lower: a safe lower bound). */
  gains: Partial<Stats>;
  abs: number;
  gilda: number;
  chapter: number;
  /** Abilities the sphere passes on (spheres from +5 carry the weapon's abilities). */
  abilities?: AbilityId[];
  /**
   * A shell: the side weapon levelled but not filled; the model chooses the items it carries (`gains`
   * are those of the empty sphere). `stats` are the side weapon's own, `sp` its SP to fill.
   */
  shell?: { sp: number; stats: Stats; maxStats: Stats };
}

export interface SolveInput {
  start: WeaponState;
  chain: string[];
  objective: Objective;
  spBonus: number;
  items: SynthSource[];
  templates: Template[];
  /** When set, a final stage is modelled in which these stats must be reached on the last weapon. */
  finalStats?: Partial<Stats>;
  finalLevel?: number;
  /**
   * Least durability on the last weapon. Durability is then modelled: +1 a level, what items add,
   * kept through build-ups up to each weapon's maximum (spheres' durability is left out, so the
   * model's is a lower bound of the simulator's).
   */
  finalDu?: number;
  /** Highest level the model may level a weapon to (bounds model size). */
  maxLevel?: number;
  /** SP to leave unspent on the weapon when the last modelled stage ends (for ability coins added afterwards). */
  reserveSp?: number;
  /** Upper bound on gilda spent on items and sphere weapons (optional). */
  maxGilda?: number;
  /** Solver time limit in seconds. */
  timeLimitSec?: number;
  /** Highest level per stage (overrides `maxLevel` where given). */
  stageMaxLevels?: number[];
  /**
   * Wanted lowest level per stage (0 or missing: none). Soft when `stageMinLevelCost` is set (each
   * level short costs that much in ABS units), so an unusual start or target still gets a plan.
   */
  stageMinLevels?: number[];
  stageMinLevelCost?: number;
  /**
   * Abilities that must come from spheres: at least `count` spheres carrying each, on stage
   * `fromStage` or later (a build-up into a weapon with the opposite ability would cancel earlier ones).
   */
  sphereAbilities?: { ability: AbilityId; fromStage: number; count: number }[];
  /**
   * A part of a plan solved in parts: a wanted ability may be left for a later part. With
   * `earlyAbilityCosts` that costs as if it came a chapter after the earliest this part can end:
   * a fixed charge, so ending the part sooner doesn't make waiting cheaper.
   */
  deferAbilities?: boolean;
  /** Places every stage in a chapter of the story; see the model notes at the top. */
  progression?: Progression;
  /** Extra points required on every build-up and final stat (absorbs rounding the model can't see). */
  statMargin?: number;
  /** Relative optimality gap for exact solves (default 0.001). ~0.01 is far faster for high-tier chains. */
  mipGap?: number;
  /**
   * Stop within this many objective units of the proven bound instead (the relative gap is then
   * ignored). For story plans, whose objective is mostly delay and ability terms: 1% of it is
   * thousands of ABS.
   */
  mipAbsGap?: number;
  /** Primal bound in objective units: solutions no better than this are pruned (used to skip chains). */
  objectiveBound?: number;
  /** Solve the continuous relaxation only (fast; used to pick candidate templates). */
  relax?: boolean;
  /** Starting values by variable name (a saved `SolveResult.solution`), see `solveLp`. */
  warmStart?: ReadonlyMap<string, number>;
}

/** Story constraints for `SolveInput.progression`. Arrays by chapter are indexed 1…8. */
export interface Progression {
  /** Earliest chapter each stage can be done in (e.g. kills the next build-up needs). */
  stageUnlock: number[];
  /** ABS and gilda the story has paid out by the end of each chapter. */
  storyAbs: number[];
  storyGilda: number[];
  /** ABS and gilda that may be ground or farmed on top, by chapter. */
  grindAbs: number[];
  grindGilda: number[];
  /** Gilda already spent before the first stage (the first weapon's price). */
  spentGilda: number;
  /** Cost (in objective units) of every stage being one chapter later (spread over the stages). */
  delayCost: number;
  /** Chapter each item is first sold in (by item index); missing = chapter 1. */
  itemChapter: number[];
  /** The last chapter any stage may be placed in (default 8): the plan must finish by then. */
  lastChapter?: number;
  /**
   * The first stage may be placed at most this many chapters after its unlock (0: work on the
   * first weapon starts as soon as it can); the other stages have no limit.
   */
  firstStageWindow?: number;
  /**
   * Reward (in objective units) per stat point per chapter the weapon holds it: a point gained in a
   * stage counts from that stage's chapter to the end of the story, so the weapon is stronger sooner
   * (stages in the same chapter are alike, the first weapon gets nothing for being first). Keep it
   * well below what a stat point costs, or it buys extra spheres.
   */
  earlyStatBonus?: number;
  /**
   * Cost per stat point lost to a cap (At aside): gains a stage's weapon can't hold, including those
   * a build-up into a weapon with a lower maximum cuts, so spheres go where their stats fit.
   */
  lostStatCost?: number;
  /**
   * Every stat should be at least this share of the weapon's maximum when the plan leaves it: at the
   * end of its last stage before the build-up, and on the final weapon (capped by the final target).
   * Earlier stages on the same weapon (the first one in chapter 2, in-between stages) may be lower.
   * Soft, with a cost per point short (`statFloorCost`) high enough to make it practically a rule.
   */
  statFloor?: number;
  statFloorCost?: number;
  /**
   * A second, lower floor at the same points (Balanced: 0.4) with a cost per point short above a
   * chapter's delay, so the plan waits rather than leave a weapon that lopsided.
   */
  minStatFloor?: number;
  minStatFloorCost?: number;
  /**
   * A floor that rises along the chain instead of `statFloor` / `minStatFloor`: the target goes from
   * `from` on the first weapon to `to` on the weapon before the final one, the minimum `gap` below.
   */
  risingFloor?: { from: number; to: number; gap: number };
  /**
   * The floor on a weapon asks for no more of a stat than the next weapon on the route can hold
   * (its maximum): the build-up would cut the rest. For a floor at the weapon's maximum (Earliest).
   */
  floorWithinNext?: boolean;
  /**
   * Abilities from spheres (`sphereAbilities`) as early as possible: the chapter of the first sphere
   * that brings each costs this much per chapter (high for ABS Up and Wealth, lower for the rest).
   */
  earlyAbilityCosts?: Partial<Record<AbilityId, number>>;
  /**
   * Weight of an ABS spent in each chapter (index 1…8): how hard it is to earn there. When set (and
   * minimising ABS), stage ABS counts at its chapter's weight instead of 1.
   */
  absWeights?: number[];
  /**
   * With `absWeights`: weigh only the ABS spent beyond what the story has paid (the grinding) by
   * its chapter, and every ABS at `flat` (see `addGrindEffort`). An experiment.
   */
  grindEffort?: { flat: number };
  /** With `earlyAbilityCosts`: no ability is charged for a chapter before this one (an experiment). */
  abilityChargeFrom?: number;
  /**
   * With `absWeights`: a chapter should spend no more ABS than the next one, up to `lastChapter`;
   * `cost` per ABS more (an experiment). `before`: ABS the parts before spent in each chapter.
   */
  risingChapters?: { cost: number; before?: number[] };
  /**
   * With `absWeights`: a chapter's ABS costs more the more of that chapter's own pay it takes:
   * above each `share` of it, `extra` times its effort weight more per ABS (an experiment).
   * `before`: ABS the parts before spent in each chapter.
   */
  chapterShares?: { tiers: { share: number; extra: number }[]; before?: number[] };
  /**
   * Cost (in objective units) of each item synthed straight onto the main weapon: its SP is gone for
   * good (SP carries over build-ups), while items inside spheres cost the main weapon nothing extra.
   * Full for the first half of the stages, then falling evenly to `mainItemCostLast` on the last one
   * (`mainItemCostAt`): the early SP are the precious ones.
   */
  mainItemCost?: number;
  mainItemCostLast?: number;
  /**
   * Cost (in objective units) of every sphere synthed onto the main weapon, on top of its ABS: the
   * work of getting, levelling and filling one more side weapon. Makes few full spheres beat many
   * part-filled ones.
   */
  sphereCost?: number;
  /**
   * At most this many spheres in a stage on a weapon on the way, so a step stays a few side
   * weapons' work. The last weapon has no cap: it is where Attack and the last points go in, and a
   * cap there pushes them onto loose items.
   */
  maxSpheresPerStage?: number;
  /**
   * Cost (in objective units) of a gilda spent in each chapter (index 1…8): a stage's gilda (its
   * items, its side weapons and what goes into them) counts by what a gilda is worth where it is
   * spent. A few hundred matter in chapter 2, a few thousand in chapter 7 do not.
   */
  gildaWeights?: number[];
  /** ABS already spent before the first stage (a plan solved in parts: the earlier parts'). */
  spentAbs?: number;
  /**
   * A plan solved in parts: where this part sits in the whole route, so the terms that go by
   * position (the rising stat floor, the main-weapon item cost, the delay spread over the stages)
   * count as they would in the whole plan.
   */
  window?: {
    weaponsBefore: number;
    weaponsTotal: number;
    stagesBefore: number;
    stagesTotal: number;
  };
}

export interface SolveResult {
  status: "optimal" | "infeasible" | "timedout" | "error";
  plan?: Plan;
  /** With `progression`: the chapter each stage is done in. */
  stageChapters?: number[];
  /** Objective value used by the solver (primary cost plus small tie-break terms). */
  value?: number;
  /** How the solve went (time to the first plan, gap when it stopped). */
  stats?: SolveStats;
  /** The solver's nonzero values, to start a later solve of the same model from (`warmStart`). */
  solution?: Record<string, number>;
}

const itemGain = (it: SynthSource, k: StatKey) => it.gains[k] ?? 0;
/** Stage j continues the weapon of stage j − 1 (same weapon, no build-up in between). */
const isContinuation = (chain: string[], j: number) => j > 0 && chain[j] === chain[j - 1];
/**
 * Objective coefficients are scaled by this so every coefficient stays an integer (all game costs are
 * integers). HiGHS then knows the objective itself is integer-valued and can round its bounds up, which
 * is what makes the exact solves fast. (Not for story plans: their delay per stage and effort weights
 * are not whole numbers.) `solveChain` unscales the reported value, so the secondary cost keeps its
 * 1/1000 tie-break weight from outside.
 */
const SCALE = 1000;

/**
 * A model under construction: the model, the helpers that add to it, and what the parts of
 * `buildModel` share.
 */
interface Build {
  input: SolveInput;
  model: LpModel;
  /** Upper bounds by variable. */
  upper: Map<string, number>;
  nStages: number;
  hasFinal: boolean;
  /** Adds a row. */
  row: (name: string, bounds: { min?: number; max?: number }) => LpRow;
  /** Adds `n` to variable `v`'s coefficient in row `r`. */
  coef: (r: string, v: string, n: number) => void;
  /** Sets `v`'s objective: the primary cost, plus a 1/SCALE weight on the others so ties resolve sensibly. */
  cost: (v: string, abs: number, gilda: number, steps?: number) => void;
  /** Whether there is a gilda budget (the row `cBudget`). */
  budget: boolean;
  /** The items a shell can be filled with (see `addShell`). */
  shellItems: { it: SynthSource; i: number }[];
  // Per stage, filled in as the stages are added (`addStage`):
  lStart: number[];
  spPerLevel: number[];
  /** Most SP a stage can have spent by its end (every weapon so far at its level cap). */
  spCap: number[];
  /** Most ABS a stage's levelling can cost (its weapon's run levelled to the cap). */
  levelAbsCap: number[];
  spend: { v: string; amount: number }[][];
  /** Index of the first stage of each stage's weapon run. */
  runStart: number[];
}

function newBuild(input: SolveInput): Build {
  const { chain, objective, items } = input;
  const hasFinal =
    input.finalStats !== undefined || input.finalLevel !== undefined || !!input.finalDu;
  const nStages = hasFinal ? chain.length : chain.length - 1;

  const upper = new Map<string, number>();
  const model: LpModel = { objective: new Map(), rows: [], integers: [], upper };
  const rows = new Map<string, LpRow>();
  const row = (name: string, bounds: { min?: number; max?: number }) => {
    const r: LpRow = { name, coeffs: new Map(), ...bounds };
    rows.set(name, r);
    model.rows.push(r);
    return r;
  };
  const coef = (r: string, v: string, n: number) => {
    if (n === 0) return;
    const m = rows.get(r)!.coeffs;
    m.set(v, (m.get(v) ?? 0) + n);
  };
  const cost = (v: string, abs: number, gilda: number, steps = 0) => {
    const primary = objective === "abs" ? abs : objective === "gilda" ? gilda : steps;
    const secondary = objective === "abs" ? gilda : abs;
    model.objective.set(v, SCALE * primary + secondary);
  };
  if (input.maxGilda !== undefined) row("cBudget", { max: input.maxGilda });
  const shellItems = items
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => !(it.gains.at ?? 0) && STAT_KEYS.some((k) => itemGain(it, k) > 0));
  return {
    input,
    model,
    upper,
    nStages,
    hasFinal,
    row,
    coef,
    cost,
    budget: input.maxGilda !== undefined,
    shellItems,
    lStart: [],
    spPerLevel: [],
    spCap: [],
    levelAbsCap: [],
    spend: [],
    runStart: [],
  };
}

/**
 * A shell: a side weapon whose items the model chooses (see Template.shell).
 * Items go in up to the shell's SP and its weapon's caps; the main weapon gets SPECTRUMIZE_KEEP
 * of each stat. With r = frac(0.6·b), one sphere adds floor(r + 0.6·x) on top of its `gains`; n
 * copies add at least n·r + 0.6·X − 0.8·n (stats move in steps of 0.2). The transfer per stat is
 * an integer t ≤ 0.6·X + (r − 0.8)·n + 0.8: exact for one copy, and for several never more than
 * that bound rounded up, which is still ≤ the truth. At items stay out (their transfer depends on
 * the main weapon's At).
 */
function addShell(
  build: Build,
  j: number,
  ti: number,
  sh: NonNullable<Template["shell"]>,
  y: string,
) {
  const { model, row, coef, cost, shellItems } = build;
  const spRow = `cShSp${j}_${ti}`;
  row(spRow, { max: 0 });
  coef(spRow, y, -sh.sp);
  for (const k of STAT_KEYS) {
    if (k === "at" || !shellItems.some(({ it }) => itemGain(it, k) > 0)) continue;
    // What one copy holds: when every item for the stat adds the same amount, whole items only
    // (room for 19 points and +2 items is 18 points a copy; counted over all copies together,
    // two copies would be allowed 19 items where they hold 18).
    const gains = new Set(shellItems.map(({ it }) => itemGain(it, k)).filter((g) => g > 0));
    const [only] = gains;
    const free = Math.max(0, sh.maxStats[k] - sh.stats[k]);
    const room = gains.size === 1 ? free - (free % only) : free;
    const cap = `cShCap${j}_${ti}_${k}`;
    row(cap, { max: 0 });
    coef(cap, y, -room);
    const kept = SPECTRUMIZE_KEEP * sh.stats[k];
    const r = Math.round((kept - Math.floor(kept)) * 5) / 5;
    const tVar = `vT${j}_${ti}_${k}`;
    const tRow = `cShT${j}_${ti}_${k}`;
    model.integers.push(tVar);
    row(tRow, { max: 0.8 });
    coef(tRow, tVar, 1);
    coef(tRow, y, 0.8 - r);
    coef(`cSt${j}_${k}`, tVar, -1);
  }
  for (const { it, i } of shellItems) {
    const q = `vQ${j}_${ti}_${i}`;
    model.integers.push(q);
    cost(q, 0, it.price ?? 0, 0);
    if (build.budget) coef("cBudget", q, it.price ?? 0);
    coef(spRow, q, 1);
    for (const k of STAT_KEYS) {
      const g = itemGain(it, k);
      if (!g || k === "at") continue;
      coef(`cShCap${j}_${ti}_${k}`, q, g);
      coef(`cShT${j}_${ti}_${k}`, q, -SPECTRUMIZE_KEEP * g);
    }
  }
}

/**
 * A stage's variables and rows: its level with the ABS curve, the At gained from levelling, the
 * stat rows (with the next build-up's requirements, or the final ones) and the items and spheres
 * it can take.
 *
 * A stage on the same weapon as the one before continues it (no build-up in between): its level,
 * ABS and levelling At count from where that weapon started, so vA/vG are cumulative over the run
 * and only the last stage of a run carries the ABS cost.
 */
function addStage(build: Build, j: number) {
  const { input, model, row, coef, cost } = build;
  const { lStart, spPerLevel, spCap, levelAbsCap, spend, runStart } = build;
  const { start, chain, spBonus } = input;
  const maxLevel = input.maxLevel ?? 40;
  const w = getWeapon(chain[j]);
  const cont = isContinuation(chain, j);
  runStart.push(cont ? runStart[j - 1] : j);
  const first = runStart[j];
  const ls = first === 0 ? start.level : 0;
  lStart.push(cont ? 0 : ls);
  spPerLevel.push(w.spPerLevel + allyBonus(w, spBonus));
  spend.push([]);

  // ----- level variable and its ABS curve -----
  const L = `vL${j}`;
  const A = `vA${j}`;
  model.integers.push(L);
  cost(A, 1, 0);
  if (cont) {
    // Only the run's last stage pays: earlier ones' vA are its cumulative ABS so far.
    model.objective.delete(`vA${j - 1}`);
    row(`cRun${j}`, { min: 0 });
    coef(`cRun${j}`, A, 1);
    coef(`cRun${j}`, `vA${j - 1}`, -1);
    row(`cLmin${j}`, { min: 0 });
    coef(`cLmin${j}`, L, 1);
    coef(`cLmin${j}`, `vL${j - 1}`, -1);
  } else {
    row(`cLmin${j}`, { min: ls });
    coef(`cLmin${j}`, L, 1);
  }
  const levelCap = Math.max(ls, input.stageMaxLevels?.[j] ?? maxLevel);
  // SP over the run telescopes to spPerLevel · (last level − ls); earlier runs are done.
  const runSp = spPerLevel[j] * Math.max(0, levelCap - ls);
  const before = first > 0 ? spCap[first - 1] : start.sp;
  spCap.push(before + runSp);
  row(`cLmax${j}`, { max: levelCap });
  coef(`cLmax${j}`, L, 1);
  const minLevel = Math.min(input.stageMinLevels?.[j] ?? 0, levelCap);
  if (minLevel > ls) {
    row(`cLfloor${j}`, { min: minLevel });
    coef(`cLfloor${j}`, L, 1);
    if (input.stageMinLevelCost) {
      coef(`cLfloor${j}`, `vLs${j}`, 1);
      model.objective.set(`vLs${j}`, SCALE * input.stageMinLevelCost);
    }
  }
  const stored = first === 0 ? start.abs : 0;
  const absAt = (m: number) => Math.max(0, absBetween(w.baseAbs, ls, m) - stored);
  levelAbsCap.push(absAt(levelCap));
  for (let m = ls; m < levelCap; m++) {
    const slope = absAt(m + 1) - absAt(m);
    const c = `cCurve${j}_${m}`;
    row(c, { min: absAt(m) - slope * m });
    coef(c, A, 1);
    coef(c, L, -slope);
  }

  // ----- At gained from levelling: +r per level for the first five levels, +1 after (concave) -----
  const r = w.requiresKills.length > 0 ? 3 : 2;
  const early = Math.max(0, 5 - ls);
  const a = `vG${j}`;
  row(`cGa${j}`, { max: -r * ls });
  coef(`cGa${j}`, a, 1);
  coef(`cGa${j}`, L, -r);
  row(`cGb${j}`, { max: -ls + early * (r - 1) });
  coef(`cGb${j}`, a, 1);
  coef(`cGb${j}`, L, -1);

  // Stat rows first so item/sphere columns can attach to them.
  const lostCost = input.progression?.lostStatCost;
  for (const k of STAT_KEYS) {
    const base = j === 0 ? start.stats[k] : cont ? 0 : buildUpBonus(w.baseStats[k]);
    // Gains the weapon can't hold are lost: with a cost on them, the row is exact and vW (the
    // points lost) carries the difference.
    const lose = lostCost && k !== "at";
    row(`cSt${j}_${k}`, lose ? { min: base, max: base } : { max: base });
    coef(`cSt${j}_${k}`, `vE${j}_${k}`, 1);
    if (lose) {
      coef(`cSt${j}_${k}`, `vW${j}_${k}`, 1);
      model.objective.set(`vW${j}_${k}`, SCALE * lostCost);
    }
    if (j > 0) coef(`cSt${j}_${k}`, `vE${j - 1}_${k}`, -1);
    if (k === "at") coef(`cSt${j}_${k}`, a, -1);
    // Levelling At is cumulative over the run: this stage adds only what came since the last one.
    if (k === "at" && cont) coef(`cSt${j}_${k}`, `vG${j - 1}`, 1);
    row(`cCap${j}_${k}`, { max: w.maxStats[k] });
    coef(`cCap${j}_${k}`, `vE${j}_${k}`, 1);
    // The build-up's requirements: on the stage before it, and already on an in-between stage
    // (one followed by a stage on the same weapon), which gets the weapon ready for its next
    // upgrade so only the build-up itself waits.
    const next = chain[j + 1];
    const upgrade = chain.slice(j + 1).find((id) => id !== chain[j]);
    if (next && upgrade) {
      const need = buildUpRequirements(getWeapon(upgrade))[k];
      if (need > 0) {
        row(`cReq${j}_${k}`, { min: Math.min(need + (input.statMargin ?? 0), w.maxStats[k]) });
        coef(`cReq${j}_${k}`, `vE${j}_${k}`, 1);
      }
    } else if (!next && input.finalStats?.[k]) {
      row(`cFin${j}_${k}`, { min: Math.min(input.finalStats[k]!, w.maxStats[k]) });
      coef(`cFin${j}_${k}`, `vE${j}_${k}`, 1);
    }
  }

  if (input.finalDu) addDurability(build, j, ls, cont, w.maxDu);
  addSynths(build, j);
}

/**
 * Durability, only when a least one is asked for: vDu[j] ≤ vDu[j−1] + the levels gained in the
 * stage + what its items add, at most the weapon's maximum; the last stage holds the goal.
 */
function addDurability(build: Build, j: number, ls: number, cont: boolean, maxDu: number) {
  const { input, row, coef, upper, nStages } = build;
  const d = `vDu${j}`;
  const c = `cDu${j}`;
  row(c, { max: (j === 0 ? input.start.du : 0) - (cont ? 0 : ls) });
  coef(c, d, 1);
  if (j > 0) coef(c, `vDu${j - 1}`, -1);
  coef(c, `vL${j}`, -1);
  if (cont) coef(c, `vL${j - 1}`, 1);
  upper.set(d, maxDu);
  if (j === nStages - 1) {
    row(`cDuFin${j}`, { min: Math.min(input.finalDu!, maxDu) });
    coef(`cDuFin${j}`, d, 1);
  }
}

/** The items and spheres a stage can take: what each costs, the SP it uses and the stats it adds. */
function addSynths(build: Build, j: number) {
  const { input, model, upper, coef, cost, hasFinal, spCap, spend } = build;
  const { chain, items, templates } = input;
  items.forEach((it, i) => {
    const v = `vX${j}_${i}`;
    model.integers.push(v);
    // Story plans: an item for Attack alone goes on the last weapon only. Attack is what is left
    // to add there once the other stats are full; on the weapons before, it would be one more
    // choice at every stage for the solver to weigh.
    const attackOnly =
      (it.gains.at ?? 0) > 0 && STAT_KEYS.every((k) => k === "at" || !itemGain(it, k));
    const lastWeapon = hasFinal && chain[j] === chain[chain.length - 1];
    // A coin: as many as its ability needs (one, or two where the first only cancels the
    // opposite), and only where no later build-up would cancel it.
    const wantedOf = it.ability
      ? input.sphereAbilities?.find((a) => a.ability === it.ability)
      : undefined;
    const coins = wantedOf && j >= wantedOf.fromStage ? wantedOf.count : 0;
    upper.set(
      v,
      it.ability
        ? coins
        : input.progression && attackOnly && !lastWeapon
          ? 0
          : Math.floor(spCap[j]),
    );
    cost(v, 0, it.price ?? 0, 0.01);
    if (build.budget) coef("cBudget", v, it.price ?? 0);
    spend[j].push({ v, amount: 1 });
    for (const k of STAT_KEYS) coef(`cSt${j}_${k}`, v, -itemGain(it, k));
    if (input.finalDu && it.gains.du) coef(`cDu${j}`, v, -it.gains.du);
  });

  templates.forEach((t, ti) => {
    const v = `vY${j}_${ti}`;
    model.integers.push(v);
    if (t.level > 0) upper.set(v, Math.floor(spCap[j] / t.level));
    cost(v, t.abs, t.gilda, 1);
    if (build.budget) coef("cBudget", v, t.gilda);
    spend[j].push({ v, amount: t.level });
    for (const k of STAT_KEYS) coef(`cSt${j}_${k}`, v, -(t.gains[k] ?? 0));
    if (t.shell) addShell(build, j, ti, t.shell, v);
  });
}

/** The SP budget, cumulative: sp0 + Σ spl_i (L_i - ls_i) - Σ spent >= 0. */
function addSpBudget(build: Build) {
  const { input, row, coef, nStages, lStart, spPerLevel, spend } = build;
  const { start, chain } = input;
  for (let j = 0; j < nStages; j++) {
    let constant = start.sp;
    for (let i = 0; i <= j; i++) constant -= spPerLevel[i] * lStart[i];
    const c = `cSp${j}`;
    row(c, { min: -constant + (j === nStages - 1 ? (input.reserveSp ?? 0) : 0) });
    for (let i = 0; i <= j; i++) {
      coef(c, `vL${i}`, spPerLevel[i]);
      // A continued weapon gains SP only for the levels since its previous stage.
      if (isContinuation(chain, i)) coef(c, `vL${i - 1}`, -spPerLevel[i]);
      for (const s of spend[i]) coef(c, s.v, -s.amount);
    }
  }
}

/** Abilities: at least one sphere carrying each (or its coin), somewhere in the chain. */
function addAbilityRows(build: Build) {
  const { input, model, upper, row, coef, nStages } = build;
  const { items, templates } = input;
  for (const { ability, fromStage, count } of input.sphereAbilities ?? []) {
    const c = `cAbility_${ability.replace(/\W/g, "_")}`;
    row(c, { min: count });
    if (input.deferAbilities) {
      const later = `vD_${ability.replace(/\W/g, "_")}`;
      model.integers.push(later);
      upper.set(later, 1);
      coef(c, later, count);
    }
    for (let j = fromStage; j < nStages; j++) {
      templates.forEach((t, ti) => {
        if (t.abilities?.includes(ability)) coef(c, `vY${j}_${ti}`, 1);
      });
      // A coin for the ability counts like a sphere that carries it.
      items.forEach((it, i) => {
        if (it.ability === ability) coef(c, `vX${j}_${i}`, 1);
      });
    }
  }
}

/** The cost of each item synthed straight onto the main weapon (`Progression.mainItemCost`). */
function addMainItemCost(build: Build, p: Progression) {
  if (!p.mainItemCost) return;
  const { input, model, nStages } = build;
  const { items } = input;
  for (let j = 0; j < nStages; j++)
    items.forEach((it, i) => {
      // (The cost is on stat items, to have them carried by side weapons: not on a coin.)
      if (it.ability) return;
      const v = `vX${j}_${i}`;
      const each = mainItemCostAt(
        j + (p.window?.stagesBefore ?? 0),
        p.window?.stagesTotal ?? nStages,
        p.mainItemCost!,
        p.mainItemCostLast ?? p.mainItemCost!,
      );
      model.objective.set(v, (model.objective.get(v) ?? 0) + SCALE * each);
    });
}

/** The stat floor where the plan leaves a weapon (`Progression.statFloor`, `minStatFloor`). */
function addStatFloor(build: Build, p: Progression) {
  if (!(p.statFloor && p.statFloorCost)) return;
  const { input, model, row, coef, nStages } = build;
  const { chain } = input;
  const weapons = chain.filter((id, j) => j === 0 || id !== chain[j - 1]);
  for (let j = 0; j < nStages; j++) {
    // Only where the plan leaves the weapon (a build-up follows) and on the final stage.
    if (j < nStages - 1 && chain[j + 1] === chain[j]) continue;
    const max = getWeapon(chain[j]).maxStats;
    const at = weapons.lastIndexOf(chain[j]);
    const share = floorShares(
      p,
      at + (p.window?.weaponsBefore ?? 0),
      p.window?.weaponsTotal ?? weapons.length,
    );
    // With `floorWithinNext`, never more than the next weapon can hold: a build-up cuts stats
    // above the new weapon's maximum.
    const nextId = chain.slice(j + 1).find((id) => id !== chain[j]);
    const held = p.floorWithinNext && nextId ? getWeapon(nextId).maxStats : undefined;
    for (const k of STAT_KEYS) {
      const want = Math.min(
        Math.round(share.target * max[k]),
        input.finalStats?.[k] ?? max[k],
        held?.[k] ?? Infinity,
      );
      if (want <= 0) continue;
      const short = `vS${j}_${k}`;
      row(`cFloor${j}_${k}`, { min: want });
      coef(`cFloor${j}_${k}`, `vE${j}_${k}`, 1);
      coef(`cFloor${j}_${k}`, short, 1);
      model.objective.set(short, SCALE * p.statFloorCost);
      if (share.min && p.minStatFloorCost) {
        const low = Math.min(Math.round(share.min * max[k]), input.finalStats?.[k] ?? max[k]);
        if (low > 0) {
          const under = `vT${j}_${k}`;
          row(`cMinFloor${j}_${k}`, { min: low });
          coef(`cMinFloor${j}_${k}`, `vE${j}_${k}`, 1);
          coef(`cMinFloor${j}_${k}`, under, 1);
          model.objective.set(under, SCALE * p.minStatFloorCost);
        }
      }
    }
  }
}

/** The chapters of a story plan: which a stage may be placed in, and what the story has paid by each. */
function storyChapters(p: Progression) {
  const chapters = [1, 2, 3, 4, 5, 6, 7, 8].filter((c) => c <= (p.lastChapter ?? 8));
  // There is no story cap: a stage may wait as long as it needs (for kills, items, gilda or the
  // side weapons that carry its abilities); the delay cost keeps it as early as it can be.
  const windowOf = (j: number) =>
    j === 0 && p.firstStageWindow !== undefined ? p.firstStageWindow : 8;
  // What the story (plus grinding) has paid by the end of each chapter: no stage placed there
  // spends more, which bounds every count and ABS a chapter choice switches on.
  const absCap = (c: number) => p.storyAbs[c] + p.grindAbs[c];
  const gildaCap = (c: number) => Math.max(0, p.storyGilda[c] + p.grindGilda[c] - p.spentGilda);
  /** The chapters stage j may be placed in. */
  const open = (j: number) =>
    chapters.filter(
      (c) => c >= (p.stageUnlock[j] ?? 1) && c <= (p.stageUnlock[j] ?? 1) + windowOf(j),
    );
  return { open, absCap, gildaCap };
}
type StoryChapters = ReturnType<typeof storyChapters>;

/**
 * Every stage in one chapter, never before the stage before it; items and spheres only once they
 * are available; and the ABS and gilda spent so far within what the story has paid by then.
 */
function addChapters(build: Build, p: Progression, story: StoryChapters) {
  const { input, model, upper, row, coef, nStages, shellItems } = build;
  const { chain, items, templates } = input;
  const { absCap, gildaCap } = story;
  /** Most of one item or sphere a stage placed in chapter c can take (its SP, ABS and gilda). */
  const most = (v: string, c: number, abs: number, gilda: number) =>
    Math.min(
      upper.get(v) ?? Infinity,
      abs > 0 ? Math.floor(absCap(c) / abs) : Infinity,
      gilda > 0 ? Math.floor(gildaCap(c) / gilda) : Infinity,
    );
  for (let j = 0; j < nStages; j++) {
    const open = story.open(j);
    const z = (c: number) => `vZ${j}_${c}`;
    row(`cOne${j}`, { min: 1, max: 1 });
    for (const c of open) {
      model.integers.push(z(c));
      coef(`cOne${j}`, z(c), 1);
      // Averaged over the stages, so a chain isn't cheaper just for having fewer of them.
      model.objective.set(
        z(c),
        (model.objective.get(z(c)) ?? 0) +
          (SCALE * p.delayCost * c) / (p.window?.stagesTotal ?? nStages),
      );
    }
    // Never earlier than the stage before.
    if (j > 0) {
      row(`cOrder${j}`, { min: 0 });
      for (const c of open) coef(`cOrder${j}`, z(c), c);
      for (const c of story.open(j - 1)) coef(`cOrder${j}`, `vZ${j - 1}_${c}`, -c);
    }
    // Items and spheres only once they are available: x ≤ Σ most(c) · z[c] over chapters ≥ theirs.
    const gate = (v: string, from: number, abs: number, gilda: number) => {
      if (from <= Math.min(...open)) return;
      const c = `cAvail_${v}`;
      row(c, { max: 0 });
      coef(c, v, 1);
      for (const ch of open)
        if (ch >= from) {
          const m = most(v, ch, abs, gilda);
          coef(c, z(ch), -(Number.isFinite(m) ? m : 1000));
        }
    };
    items.forEach((it, i) => gate(`vX${j}_${i}`, p.itemChapter[i] ?? 1, 0, it.price ?? 0));
    templates.forEach((t, ti) => {
      gate(`vY${j}_${ti}`, t.chapter, t.abs, t.gilda);
      if (t.shell)
        for (const { it, i } of shellItems)
          gate(`vQ${j}_${ti}_${i}`, p.itemChapter[i] ?? 1, 0, it.price ?? 0);
    });
    // ABS and gilda spent so far within what the story (plus grinding) has paid by then.
    const absRow = `cStoryAbs${j}`;
    const gildaRow = `cStoryGilda${j}`;
    row(absRow, { max: p.spentAbs ? -p.spentAbs : 0 });
    row(gildaRow, { max: -p.spentGilda });
    for (const c of open) {
      coef(absRow, z(c), -(p.storyAbs[c] + p.grindAbs[c]));
      coef(gildaRow, z(c), -(p.storyGilda[c] + p.grindGilda[c]));
    }
    for (let i = 0; i <= j; i++) {
      coef(absRow, `vA${i}`, 1);
      // vA is cumulative over a weapon run, so a continued stage adds only its increase.
      if (isContinuation(chain, i)) coef(absRow, `vA${i - 1}`, -1);
      items.forEach((it, ii) => coef(gildaRow, `vX${i}_${ii}`, it.price ?? 0));
      templates.forEach((t, ti) => {
        coef(absRow, `vY${i}_${ti}`, t.abs);
        coef(gildaRow, `vY${i}_${ti}`, t.gilda);
        if (t.shell)
          for (const { it, i: ii } of shellItems)
            coef(gildaRow, `vQ${i}_${ti}_${ii}`, it.price ?? 0);
      });
    }
  }
}

/**
 * Early stats: the points a stage adds (S[j], all stats) count once per chapter from the stage's
 * chapter to the end. U[j][c] carries S[j] when the stage is in chapter c (0 otherwise); N[j]
 * takes a stage that loses points overall, charged at its latest chapter's full weight.
 */
function addEarlyStats(build: Build, p: Progression, story: StoryChapters) {
  if (!p.earlyStatBonus) return;
  const { input, model, row, coef, nStages } = build;
  const { start, chain } = input;
  const end = p.lastChapter ?? 8;
  for (let j = 0; j < nStages; j++) {
    const open = story.open(j);
    const w = getWeapon(chain[j]);
    const most = STAT_KEYS.reduce((n, k) => n + w.maxStats[k], 0);
    const gain = `cGain${j}`;
    const held = (c: number) => end + 1 - c;
    row(gain, { max: j === 0 ? -STAT_KEYS.reduce((n, k) => n + start.stats[k], 0) : 0 });
    for (const k of STAT_KEYS) {
      coef(gain, `vE${j}_${k}`, -1);
      if (j > 0) coef(gain, `vE${j - 1}_${k}`, 1);
    }
    coef(gain, `vN${j}`, -1);
    model.objective.set(`vN${j}`, SCALE * p.earlyStatBonus * held(Math.min(...open)));
    for (const c of open) {
      const u = `vU${j}_${c}`;
      coef(gain, u, 1);
      model.objective.set(u, -SCALE * p.earlyStatBonus * held(c));
      row(`cGainZ${j}_${c}`, { max: 0 });
      coef(`cGainZ${j}_${c}`, u, 1);
      coef(`cGainZ${j}_${c}`, `vZ${j}_${c}`, -most);
    }
  }
}

/**
 * ABS weighted by the effort of earning it where it is spent: a stage's ABS (its levelling and
 * its spheres) counts at its chapter's weight. B[j][c] carries stage j's ABS when it is placed in
 * chapter c (and is 0 otherwise); its ABS no longer counts at weight 1.
 */
function addEffort(build: Build, p: Progression, story: StoryChapters) {
  if (!(p.absWeights && build.input.objective === "abs")) return;
  if (p.grindEffort) return addGrindEffort(build, p, story, p.absWeights, p.grindEffort.flat);
  const { input, model, row, coef, nStages, levelAbsCap, spCap } = build;
  const { chain, templates } = input;
  const { absCap } = story;
  // A stage's ABS is part of what is spent by its chapter, so at most that chapter's cap; and
  // at most its levelling plus all its SP in the spheres with the most ABS per SP.
  const absPerSp = Math.max(
    0,
    ...templates.map((t) => (t.level > 0 ? t.abs / t.level : t.abs > 0 ? Infinity : 0)),
  );
  const stageAbsCap = levelAbsCap.map((a, j) => Math.ceil(a + absPerSp * spCap[j]));
  for (let j = 0; j < nStages; j++) {
    const open = story.open(j);
    model.objective.delete(`vA${j}`);
    const e = `cEffort${j}`;
    row(e, { min: 0, max: 0 });
    coef(e, `vA${j}`, -1);
    if (isContinuation(chain, j)) coef(e, `vA${j - 1}`, 1);
    templates.forEach((t, ti) => {
      const v = `vY${j}_${ti}`;
      coef(e, v, -t.abs);
      model.objective.set(v, (model.objective.get(v) ?? 0) - SCALE * t.abs);
    });
    for (const c of open) {
      const b = `vB${j}_${c}`;
      coef(e, b, 1);
      model.objective.set(b, SCALE * p.absWeights[c]);
      row(`cEffZ${j}_${c}`, { max: 0 });
      coef(`cEffZ${j}_${c}`, b, 1);
      coef(`cEffZ${j}_${c}`, `vZ${j}_${c}`, -Math.min(absCap(c), stageAbsCap[j]));
    }
  }
  if (p.risingChapters) addRisingChapters(build, p, story, p.risingChapters);
  if (p.chapterShares) addChapterShares(build, p, story, p.chapterShares);
}

/** O[c][k] ≥ ABS(c) − share_k · pay(c), at extra_k times chapter c's effort weight. */
function addChapterShares(
  build: Build,
  p: Progression,
  story: StoryChapters,
  rule: NonNullable<Progression["chapterShares"]>,
) {
  const { model, row, coef, nStages } = build;
  const opens = Array.from({ length: nStages }, (_, j) => story.open(j));
  const chapters = [...new Set(opens.flat())].filter((c) => c >= 2);
  for (const c of chapters) {
    const pay = p.storyAbs[c] - (p.storyAbs[c - 1] ?? 0);
    const before = rule.before?.[c] ?? 0;
    rule.tiers.forEach(({ share, extra }, k) => {
      const r = `cShare${c}_${k}`;
      const o = `vO${c}_${k}`;
      row(r, { max: Math.round(share * pay) - before });
      opens.forEach((open, j) => {
        if (open.includes(c)) coef(r, `vB${j}_${c}`, 1);
      });
      coef(r, o, -1);
      model.objective.set(o, SCALE * extra * p.absWeights![c]);
    });
  }
}

/**
 * Each chapter spends no more ABS than the next (soft): R[c] ≥ ABS(c) − ABS(c + 1), where a
 * chapter's ABS is what the parts before spent there plus the B[j][c] of this solve's stages.
 */
function addRisingChapters(
  build: Build,
  p: Progression,
  story: StoryChapters,
  rule: { cost: number; before?: number[] },
) {
  const { model, row, coef, nStages } = build;
  const before = (c: number) => rule.before?.[c] ?? 0;
  const last = p.lastChapter ?? 8;
  const opens = Array.from({ length: nStages }, (_, j) => story.open(j));
  for (let c = 2; c < last; c++) {
    const here = opens.some((o) => o.includes(c));
    const next = opens.some((o) => o.includes(c + 1));
    if (!here && before(c) <= before(c + 1)) continue;
    if (!here && !next) continue;
    const r = `cRise${c}`;
    row(r, { max: before(c + 1) - before(c) });
    opens.forEach((o, j) => {
      if (o.includes(c)) coef(r, `vB${j}_${c}`, 1);
      if (o.includes(c + 1)) coef(r, `vB${j}_${c + 1}`, -1);
    });
    coef(r, `vRise${c}`, -1);
    model.objective.set(`vRise${c}`, SCALE * rule.cost);
  }
}

/**
 * The other way to weigh ABS (`grindEffort`): ABS the story has paid is earned by playing on, so
 * only what is spent beyond it costs effort. Every ABS counts at `flat`; E[c] is the ABS ground in
 * chapter c, at its chapter's weight, and must cover, for every stage and the chapter it is
 * placed in, what has been spent by then beyond what the story has paid by then.
 */
function addGrindEffort(
  build: Build,
  p: Progression,
  story: StoryChapters,
  weights: number[],
  flat: number,
) {
  const { input, model, row, coef, nStages } = build;
  const { chain, templates } = input;
  for (let j = 0; j < nStages; j++) {
    const a = `vA${j}`;
    if (model.objective.has(a))
      model.objective.set(a, model.objective.get(a)! - SCALE * (1 - flat));
    templates.forEach((t, ti) => {
      const v = `vY${j}_${ti}`;
      model.objective.set(v, (model.objective.get(v) ?? 0) - SCALE * t.abs * (1 - flat));
    });
  }
  const chapters = [...new Set(Array.from({ length: nStages }, (_, j) => story.open(j)).flat())];
  for (const c of chapters) model.objective.set(`vGrind${c}`, SCALE * weights[c]);
  const spent = p.spentAbs ?? 0;
  const big = Math.max(...chapters.map((c) => story.absCap(c))) + spent;
  for (let j = 0; j < nStages; j++)
    for (const c of story.open(j)) {
      // Σ E[c' ≤ c] ≥ spent + ABS through stage j − story by c, when stage j is in chapter c.
      const r = `cGrind${j}_${c}`;
      row(r, { min: spent - p.storyAbs[c] - big });
      for (const g of chapters) if (g <= c) coef(r, `vGrind${g}`, 1);
      coef(r, `vZ${j}_${c}`, -big);
      for (let i = 0; i <= j; i++) {
        coef(r, `vA${i}`, -1);
        if (isContinuation(chain, i)) coef(r, `vA${i - 1}`, 1);
        templates.forEach((t, ti) => coef(r, `vY${i}_${ti}`, -t.abs));
      }
    }
}

/**
 * Gilda by what it is worth where it is spent: H[j][c] carries stage j's gilda when the stage is
 * placed in chapter c (and is 0 otherwise).
 */
function addGildaWorth(build: Build, p: Progression, story: StoryChapters) {
  if (!(p.gildaWeights && build.input.objective === "abs")) return;
  const { input, model, row, coef, nStages, shellItems } = build;
  const { items, templates } = input;
  const { gildaCap } = story;
  for (let j = 0; j < nStages; j++) {
    const open = story.open(j);
    const g = `cGildaAt${j}`;
    row(g, { min: 0, max: 0 });
    items.forEach((it, i) => coef(g, `vX${j}_${i}`, -(it.price ?? 0)));
    templates.forEach((t, ti) => {
      coef(g, `vY${j}_${ti}`, -t.gilda);
      if (t.shell)
        for (const { it, i } of shellItems) coef(g, `vQ${j}_${ti}_${i}`, -(it.price ?? 0));
    });
    for (const c of open) {
      const h = `vH${j}_${c}`;
      coef(g, h, 1);
      model.objective.set(h, SCALE * p.gildaWeights[c]);
      row(`cGildaZ${j}_${c}`, { max: 0 });
      coef(`cGildaZ${j}_${c}`, h, 1);
      coef(`cGildaZ${j}_${c}`, `vZ${j}_${c}`, -gildaCap(c));
    }
  }
}

/**
 * Early abilities: F[a][j] picks the stage of the first sphere that brings ability a (it must
 * have one), and C[a] ≥ that stage's chapter costs the ability's early cost per chapter.
 */
function addEarlyAbilities(build: Build, p: Progression, story: StoryChapters) {
  const { input, model, row, coef, nStages } = build;
  const { items, templates } = input;
  for (const { ability, fromStage } of input.sphereAbilities ?? []) {
    const each = p.earlyAbilityCosts?.[ability];
    if (!each) continue;
    const a = ability.replace(/\W/g, "_");
    const when = `vC_${a}`;
    model.objective.set(when, SCALE * each);
    row(`cFirst_${a}`, { min: 1, max: 1 });
    // A bound the relaxation can see (the per-stage rows below are big-M, so there C costs
    // almost nothing): the ability comes no earlier than its first sphere can be made, nor than
    // the stage that brings it unlocks. It more than doubles the proven bound of a long chain.
    const earliest = Math.min(
      ...templates.filter((t) => t.abilities?.includes(ability)).map((t) => t.chapter),
      ...items.flatMap((it, i) => (it.ability === ability ? [p.itemChapter[i] ?? 1] : [])),
    );
    row(`cFirstLo_${a}`, { min: 0 });
    coef(`cFirstLo_${a}`, when, 1);
    if (p.abilityChargeFrom) {
      row(`cFirstFrom_${a}`, { min: p.abilityChargeFrom });
      coef(`cFirstFrom_${a}`, when, 1);
    }
    if (input.deferAbilities) {
      // Left for a later part: no first sphere here, and the chapter after the earliest this
      // part can end is charged (or the ability's own earliest chapter, when that is later).
      const charged = Math.max((p.stageUnlock[nStages - 1] ?? 1) + 1, Math.min(earliest, 8));
      coef(`cFirst_${a}`, `vD_${a}`, 1);
      coef(`cFirstLo_${a}`, `vD_${a}`, -charged);
    }
    for (let j = fromStage; j < nStages; j++) {
      const first = `vF_${a}_${j}`;
      model.integers.push(first);
      coef(`cFirst_${a}`, first, 1);
      coef(`cFirstLo_${a}`, first, -Math.max(p.stageUnlock[j] ?? 1, earliest));
      const has = `cFirstHas_${a}_${j}`;
      row(has, { max: 0 });
      coef(has, first, 1);
      templates.forEach((t, ti) => {
        if (t.abilities?.includes(ability)) coef(has, `vY${j}_${ti}`, -1);
      });
      items.forEach((it, i) => {
        if (it.ability === ability) coef(has, `vX${j}_${i}`, -1);
      });
      // C ≥ chapter(j) − last · (1 − F[j]), last being the latest chapter stage j can be in.
      const open = story.open(j);
      const last = Math.max(...open);
      const at = `cFirstCh_${a}_${j}`;
      row(at, { min: -last });
      coef(at, when, 1);
      coef(at, first, -last);
      for (const c of open) coef(at, `vZ${j}_${c}`, -c);
    }
  }
}

/** At most `maxSpheresPerStage` spheres in a stage on the way, and `sphereCost` for every sphere. */
function addSphereRules(build: Build, p: Progression) {
  const { input, model, row, coef, nStages, hasFinal } = build;
  const { chain, templates } = input;
  if (p.maxSpheresPerStage)
    for (let j = 0; j < nStages; j++) {
      if (hasFinal && chain[j] === chain[chain.length - 1]) continue;
      row(`cMaxSph${j}`, { max: p.maxSpheresPerStage });
      templates.forEach((_, ti) => coef(`cMaxSph${j}`, `vY${j}_${ti}`, 1));
    }
  if (p.sphereCost)
    for (let j = 0; j < nStages; j++)
      templates.forEach((_, ti) => {
        const v = `vY${j}_${ti}`;
        model.objective.set(v, (model.objective.get(v) ?? 0) + SCALE * p.sphereCost!);
      });
}

export function buildModel(input: SolveInput) {
  const build = newBuild(input);
  const { model, row, coef, nStages, hasFinal } = build;
  for (let j = 0; j < nStages; j++) addStage(build, j);
  if (input.finalLevel !== undefined && nStages > 0) {
    row("cFinLevel", { min: input.finalLevel });
    coef("cFinLevel", `vL${nStages - 1}`, 1);
  }
  addSpBudget(build);
  addAbilityRows(build);
  const p = input.progression;
  if (p) {
    addMainItemCost(build, p);
    addStatFloor(build, p);
    const story = storyChapters(p);
    addChapters(build, p, story);
    addEarlyStats(build, p, story);
    addEffort(build, p, story);
    addGildaWorth(build, p, story);
    addEarlyAbilities(build, p, story);
    addSphereRules(build, p);
  }
  return { model, nStages, hasFinal };
}

/**
 * A variable's name for saving: the model numbers items and sphere templates by their position in
 * this solve's lists, which change with the game data or item set, so saved values name them by item
 * name and template id instead (a saved value then means the same thing, or matches nothing).
 */
function stableName(name: string, items: SynthSource[], templates: Template[]): string {
  const item = (i: string) => `item:${items[Number(i)]?.name ?? `#${i}`}`;
  // A side weapon can have several recipes under one id (a cheaper one once an item it uses goes
  // on sale): those are told apart by chapter and cost, or one's values would land on the other.
  const tpl = (t: string) => {
    const own = templates[Number(t)];
    if (!own) return `sphere:#${t}`;
    const shared = templates.some((o) => o !== own && o.id === own.id);
    return `sphere:${own.id}${shared ? `@${own.chapter}:${own.abs}:${own.gilda}` : ""}`;
  };
  let m: RegExpMatchArray | null;
  if ((m = name.match(/^vX(\d+)_(\d+)$/))) return `vX${m[1]}|${item(m[2])}`;
  if ((m = name.match(/^vY(\d+)_(\d+)$/))) return `vY${m[1]}|${tpl(m[2])}`;
  if ((m = name.match(/^vQ(\d+)_(\d+)_(\d+)$/))) return `vQ${m[1]}|${tpl(m[2])}|${item(m[3])}`;
  if ((m = name.match(/^vT(\d+)_(\d+)_([a-z]+)$/))) return `vT${m[1]}|${tpl(m[2])}|${m[3]}`;
  return name;
}

/** A saved solution (by stable name) as starting values for this model's variables. */
function startValues(
  model: LpModel,
  saved: ReadonlyMap<string, number>,
  stable: (name: string) => string,
): Map<string, number> {
  const names = new Set([...model.objective.keys(), ...model.integers]);
  for (const r of model.rows) for (const v of r.coeffs.keys()) names.add(v);
  const byStable = new Map([...names].map((n) => [stable(n), n]));
  const warm = new Map<string, number>();
  for (const [n, v] of saved) {
    const own = byStable.get(n);
    if (own) warm.set(own, v);
  }
  // Every other variable starts at 0, so HiGHS gets a complete start to check.
  for (const n of names) if (!warm.has(n)) warm.set(n, 0);
  return warm;
}

/** A stage's synths as the solution has them: its items, and its spheres with their shells filled. */
function stageSynths(input: SolveInput, j: number, get: (name: string) => number): SynthUse[] {
  const { items, templates } = input;
  const synths: SynthUse[] = [];
  items.forEach((it, i) => {
    const n = get(`vX${j}_${i}`);
    if (n > 0) synths.push({ kind: "item", name: it.name, count: n });
  });
  templates.forEach((t, ti) => {
    const n = get(`vY${j}_${ti}`);
    if (!n) return;
    if (!t.shell) {
      for (let c = 0; c < n; c++) synths.push({ kind: "sphere", recipe: t.recipe });
      return;
    }
    // Share the chosen items out over the copies: one material as far as a copy takes it, the
    // leftovers in one copy (fills.ts). Any split within the copies' SP and caps passes on at
    // least what the model counted for the batch.
    const sh = t.shell;
    const fills = packFills(
      n,
      sh.sp,
      Object.fromEntries(
        STAT_KEYS.map((k) => [k, Math.max(0, sh.maxStats[k] - sh.stats[k])]),
      ) as Stats,
      items.map((it, i) => ({
        name: it.name,
        count: get(`vQ${j}_${ti}_${i}`),
        gains: it.gains,
      })),
    );
    for (const fill of fills) {
      const recipe = structuredClone(t.recipe);
      const last = recipe.stages[recipe.stages.length - 1];
      for (const [name, count] of fill) last.synths.push({ kind: "item", name, count });
      synths.push({ kind: "sphere", recipe });
    }
  });
  return synths;
}

export async function solveChain(input: SolveInput): Promise<SolveResult> {
  const { model, nStages, hasFinal } = buildModel(input);
  if (input.relax) model.integers = [];
  const stable = (n: string) => stableName(n, input.items, input.templates);
  const warm = input.warmStart?.size ? startValues(model, input.warmStart, stable) : undefined;
  const sol = await solveLp(model, {
    timeLimitSec: input.timeLimitSec,
    ...(input.mipAbsGap !== undefined
      ? { mipGap: 0, mipAbsGap: input.mipAbsGap * SCALE }
      : { mipGap: input.mipGap }),
    objectiveBound: input.objectiveBound === undefined ? undefined : input.objectiveBound * SCALE,
    ...(warm ? { start: warm } : {}),
  });
  const stats = sol.stats;
  if (sol.status === "infeasible" || sol.status === "error") return { status: sol.status, stats };
  if (!sol.values.size) return { status: sol.status, stats };

  const get = (name: string) => Math.round(sol.values.get(name) ?? 0);
  const { chain, start } = input;
  const stages: Stage[] = Array.from({ length: nStages }, (_, j) => ({
    weaponId: chain[j],
    levelTo: get(`vL${j}`),
    synths: stageSynths(input, j, get),
  }));
  if (!hasFinal) stages.push({ weaponId: chain[chain.length - 1], levelTo: 0, synths: [] });
  // Undo the objective scaling (see SCALE); the value keeps the 1/1000 secondary tie-break weight.
  const value = sol.value === undefined ? undefined : sol.value / SCALE;
  const stageChapters = input.progression
    ? Array.from(
        { length: nStages },
        (_, j) => [1, 2, 3, 4, 5, 6, 7, 8].find((c) => get(`vZ${j}_${c}`) === 1) ?? 8,
      )
    : undefined;
  // An in-between stage (one followed by a stage on the same weapon, which then does the build-up)
  // that the model left empty is no step at all.
  const keep = stages.map(
    (st, j) =>
      !(
        j + 1 < nStages &&
        isContinuation(chain, j + 1) &&
        st.synths.length === 0 &&
        st.levelTo ===
          (j === 0 ? start.level : isContinuation(chain, j) ? stages[j - 1].levelTo : 0)
      ),
  );
  return {
    status: sol.status,
    plan: { stages: stages.filter((_, j) => keep[j]) },
    value,
    ...(stageChapters ? { stageChapters: stageChapters.filter((_, j) => keep[j]) } : {}),
    stats,
    ...(input.relax
      ? {}
      : {
          solution: Object.fromEntries(
            [...sol.values]
              .filter(([, v]) => Math.abs(v) > 1e-9)
              .map(([n, v]) => [stable(n), Math.round(v * 1e6) / 1e6]),
          ),
        }),
  };
}
