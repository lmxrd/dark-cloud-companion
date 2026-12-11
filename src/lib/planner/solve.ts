// The cheapest way up a build-up chain: given a chain of weapons, picks the level-ups and synth
// items that meet every build-up requirement at the least ABS (gilda second), as a mixed-integer
// linear program (HiGHS). The sphere catalogue (templates.ts) uses it for side weapons built up
// from a cheaper one (a True Battle Wrench from a Battle Wrench).
//
// Model (per stage j, weapon w_j, stat k):
//   e[j][k]  = effective stat at the end of stage j (only ever feeds ≥ constraints, so "≤ growth" is safe)
//   e[j][k] ≤ e[j-1][k] + Σ item gains + level-up At                                   (growth)
//   e[j][k] ≤ cap(w_j, k)                                                              (weapon cap)
//   e[j][k] ≥ requirement of the next weapon                                           (build-up gate)
//   Σ SP gained from levelling (cumulative) ≥ Σ SP spent on items (cumulative)
// ABS for levelling is the exact convex cost curve, linearised with secants (tight at integers).
import { DAMAGE_STAT_KEYS } from "@/lib/game/weapons/stat-keys";
import {
  absBetween,
  buildUpBonus,
  buildUpRequirements,
  type WeaponState,
} from "@/lib/game/weapons/mechanics";
import { solveLp, type LpModel, type LpRow } from "./highs";
import { allyBonus, getWeapon, type SynthSource } from "./sources";
import type { Plan, Stage, SynthUse } from "./types";

interface SolveInput {
  start: WeaponState;
  chain: string[];
  spBonus: number;
  items: SynthSource[];
  /** The least level of the last weapon (a stage of its own on it). */
  finalLevel: number;
  /** Highest level the model may level a weapon to (bounds model size). */
  maxLevel?: number;
  /** Solver time limit in seconds. */
  timeLimitSec?: number;
  /** Relative optimality gap. */
  mipGap?: number;
}

interface SolveResult {
  status: "optimal" | "infeasible" | "timedout" | "error";
  plan?: Plan;
}

/** Stage j continues the weapon of stage j − 1 (same weapon, no build-up in between). */
const isContinuation = (chain: string[], j: number) => j > 0 && chain[j] === chain[j - 1];
/**
 * Objective coefficients are scaled by this so every coefficient stays an integer (all game costs are
 * integers). HiGHS then knows the objective itself is integer-valued and can round its bounds up, which
 * is what makes the solves fast.
 */
const SCALE = 1000;

/** A model under construction: the model, the helpers that add to it, and what its parts share. */
interface Build {
  input: SolveInput;
  model: LpModel;
  /** Upper bounds by variable. */
  upper: Map<string, number>;
  nStages: number;
  /** Adds a row. */
  row: (name: string, bounds: { min?: number; max?: number }) => LpRow;
  /** Adds `n` to variable `v`'s coefficient in row `r`. */
  coef: (r: string, v: string, n: number) => void;
  /** Sets `v`'s objective: ABS, plus a 1/SCALE weight on gilda so ties resolve sensibly. */
  cost: (v: string, abs: number, gilda: number) => void;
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
  const nStages = input.chain.length;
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
  const cost = (v: string, abs: number, gilda: number) => {
    model.objective.set(v, SCALE * abs + gilda);
  };
  return {
    input,
    model,
    upper,
    nStages,
    row,
    coef,
    cost,
    lStart: [],
    spPerLevel: [],
    spCap: [],
    levelAbsCap: [],
    spend: [],
    runStart: [],
  };
}

/**
 * A stage's variables and rows: its level with the ABS curve, the At gained from levelling, the
 * stat rows (with the next build-up's requirements) and the items it can take.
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
  const levelCap = Math.max(ls, maxLevel);
  // SP over the run telescopes to spPerLevel · (last level − ls); earlier runs are done.
  const runSp = spPerLevel[j] * Math.max(0, levelCap - ls);
  const before = first > 0 ? spCap[first - 1] : start.sp;
  spCap.push(before + runSp);
  row(`cLmax${j}`, { max: levelCap });
  coef(`cLmax${j}`, L, 1);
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
  for (const k of DAMAGE_STAT_KEYS) {
    const base = j === 0 ? start.stats[k] : cont ? 0 : buildUpBonus(w.baseStats[k]);
    row(`cSt${j}_${k}`, { max: base });
    coef(`cSt${j}_${k}`, `vE${j}_${k}`, 1);
    if (j > 0) coef(`cSt${j}_${k}`, `vE${j - 1}_${k}`, -1);
    if (k === "at") coef(`cSt${j}_${k}`, a, -1);
    // Levelling At is cumulative over the run: this stage adds only what came since the last one.
    if (k === "at" && cont) coef(`cSt${j}_${k}`, `vG${j - 1}`, 1);
    row(`cCap${j}_${k}`, { max: w.maxStats[k] });
    coef(`cCap${j}_${k}`, `vE${j}_${k}`, 1);
    // The build-up's requirements: on the stage before it, and already on an in-between stage
    // (one followed by a stage on the same weapon), which gets the weapon ready for its next
    // upgrade so only the build-up itself waits.
    const upgrade = chain.slice(j + 1).find((id) => id !== chain[j]);
    if (chain[j + 1] && upgrade) {
      const need = buildUpRequirements(getWeapon(upgrade))[k];
      if (need > 0) {
        row(`cReq${j}_${k}`, { min: Math.min(need, w.maxStats[k]) });
        coef(`cReq${j}_${k}`, `vE${j}_${k}`, 1);
      }
    }
  }

  addItems(build, j);
}

/** The items a stage can take: what each costs, the SP it uses and the stats it adds. */
function addItems(build: Build, j: number) {
  const { input, model, upper, coef, cost, spCap, spend } = build;
  input.items.forEach((it, i) => {
    const v = `vX${j}_${i}`;
    model.integers.push(v);
    // A coin brings an ability, which a side weapon's recipe has no use for.
    upper.set(v, it.ability ? 0 : Math.floor(spCap[j]));
    cost(v, 0, it.price ?? 0);
    spend[j].push({ v, amount: 1 });
    for (const k of DAMAGE_STAT_KEYS) coef(`cSt${j}_${k}`, v, -(it.gains[k] ?? 0));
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
    row(c, { min: -constant });
    for (let i = 0; i <= j; i++) {
      coef(c, `vL${i}`, spPerLevel[i]);
      // A continued weapon gains SP only for the levels since its previous stage.
      if (isContinuation(chain, i)) coef(c, `vL${i - 1}`, -spPerLevel[i]);
      for (const s of spend[i]) coef(c, s.v, -s.amount);
    }
  }
}

function buildModel(input: SolveInput) {
  const build = newBuild(input);
  const { model, row, coef, nStages } = build;
  for (let j = 0; j < nStages; j++) addStage(build, j);
  row("cFinLevel", { min: input.finalLevel });
  coef("cFinLevel", `vL${nStages - 1}`, 1);
  addSpBudget(build);
  return { model, nStages };
}

/** A stage's items as the solution has them. */
function stageSynths(input: SolveInput, j: number, get: (name: string) => number): SynthUse[] {
  const synths: SynthUse[] = [];
  input.items.forEach((it, i) => {
    const n = get(`vX${j}_${i}`);
    if (n > 0) synths.push({ kind: "item", name: it.name, count: n });
  });
  return synths;
}

export async function solveChain(input: SolveInput): Promise<SolveResult> {
  const { model, nStages } = buildModel(input);
  const sol = await solveLp(model, { timeLimitSec: input.timeLimitSec, mipGap: input.mipGap });
  if (sol.status === "infeasible" || sol.status === "error") return { status: sol.status };
  if (!sol.values.size) return { status: sol.status };

  const get = (name: string) => Math.round(sol.values.get(name) ?? 0);
  const { chain, start } = input;
  const stages: Stage[] = Array.from({ length: nStages }, (_, j) => ({
    weaponId: chain[j],
    levelTo: get(`vL${j}`),
    synths: stageSynths(input, j, get),
  }));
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
  return { status: sol.status, plan: { stages: stages.filter((_, j) => keep[j]) } };
}
