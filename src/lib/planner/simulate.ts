// Exact, rule-checking simulator: replays a Plan with the real mechanics and totals its cost.
// The optimiser proposes plans; this is the source of truth for whether they are valid.
import {
  absBetween,
  buildUp,
  canBuildUp,
  freshState,
  levelUpTo,
  sphereFromWeapon,
  statShortfalls,
  synth,
  MIN_SPHERE_LEVEL,
  type WeaponState,
} from "@/lib/weapons/mechanics";
import { STAT_KEYS } from "@/lib/stat-keys";
import type { AbilityId } from "@/lib/schemas";
import { allyBonus, getWeapon, synthSourceByName } from "./sources";
import {
  acquireGilda,
  type AfterSynth,
  type Cost,
  type LogEntry,
  type Plan,
  type Recipe,
  type SimulationResult,
  type Stage,
} from "./types";

export interface SimOptions {
  /** 1: the support ally for each weapon type is along (+1 SP per level where one exists; see allyBonus). */
  spBonus: number;
}

const defaultSimOptions: SimOptions = { spBonus: 1 };

interface Run {
  state: WeaponState;
  cost: Cost;
  log: LogEntry[];
  errors: string[];
}

function runStages(
  run: Run,
  stages: Stage[],
  opts: SimOptions,
  depth: number,
  onStage?: (i: number, phase: "start" | "end") => void,
) {
  const runOne = (stage: Stage, i: number) => {
    const weapon = getWeapon(stage.weaponId);
    if (run.state.weaponId !== stage.weaponId) {
      run.errors.push(
        `stage ${i + 1} expects ${stage.weaponId} but the weapon is ${run.state.weaponId}`,
      );
      return;
    }
    const start = { level: run.state.level, stats: { ...run.state.stats }, du: run.state.du };

    if (stage.levelTo > run.state.level) {
      const from = run.state.level;
      const abs = Math.max(0, absBetween(weapon.baseAbs, from, stage.levelTo) - run.state.abs);
      run.state = levelUpTo(run.state, weapon, stage.levelTo, allyBonus(weapon, opts.spBonus));
      run.cost.abs += abs;
      run.cost.steps += 1;
      run.log.push({ type: "level", weaponId: weapon.id, from, to: stage.levelTo, abs, depth });
    } else if (stage.levelTo < run.state.level) {
      run.errors.push(
        `${weapon.name}: cannot level down to +${stage.levelTo} (already +${run.state.level})`,
      );
    }

    const after = (at: number, before: AfterSynth["before"], carried: AfterSynth["carried"]) => ({
      at,
      before,
      carried,
      sp: run.state.sp,
      stats: { ...run.state.stats },
      du: run.state.du,
      abilities: [...run.state.abilities],
    });
    for (const [at, use] of stage.synths.entries()) {
      const before = { stats: { ...run.state.stats }, du: run.state.du };
      if (use.kind === "item") {
        const src = synthSourceByName.get(use.name);
        if (!src) {
          run.errors.push(`unknown synth item: ${use.name}`);
          continue;
        }
        if (run.state.sp < use.count) {
          run.errors.push(
            `${weapon.name}: needs ${use.count} SP for ${use.name} ×${use.count}, only ${run.state.sp} left`,
          );
          continue;
        }
        const gains = Object.fromEntries(
          Object.entries(src.gains).map(([k, v]) => [k, (v ?? 0) * use.count]),
        );
        run.state = synth(
          run.state,
          weapon,
          gains,
          use.count,
          src.ability ? Array<AbilityId>(use.count).fill(src.ability) : [],
        );
        const gilda = use.found ? 0 : (src.price ?? 0) * use.count;
        run.cost.gilda += gilda;
        run.cost.steps += 1;
        run.log.push({
          type: "item",
          name: use.name,
          count: use.count,
          sp: use.count,
          gilda,
          after: after(at, before, gains),
          depth,
        });
      } else {
        const sub = simulateRecipe(use.recipe, opts, depth + 1);
        if (!use.prepared) {
          run.cost.abs += sub.cost.abs;
          run.cost.gilda += sub.cost.gilda;
          run.cost.steps += sub.cost.steps;
        } else if (use.itemsHere) {
          // Bought and levelled earlier: what goes into it last is bought and synthed now.
          const made = simulateRecipe(unfilled(use.recipe), opts, depth + 1).cost;
          run.cost.abs += sub.cost.abs - made.abs;
          run.cost.gilda += sub.cost.gilda - made.gilda;
          run.cost.steps += sub.cost.steps - made.steps;
        }
        run.cost.steps += 1;
        run.log.push(...sub.log);
        run.errors.push(...sub.errors);
        const aux = sub.state;
        if (aux.level < MIN_SPHERE_LEVEL)
          run.errors.push(`${getWeapon(aux.weaponId).name} sphere is below +${MIN_SPHERE_LEVEL}`);
        const sphere = sphereFromWeapon(aux, run.state.stats.at);
        if (run.state.sp < sphere.sp) {
          run.errors.push(
            `${weapon.name}: needs ${sphere.sp} SP for a ${getWeapon(aux.weaponId).name} +${aux.level} sphere, only ${run.state.sp} left`,
          );
          continue;
        }
        const passed = aux.level >= MIN_SPHERE_LEVEL ? aux.abilities : [];
        run.state = synth(run.state, weapon, { ...sphere.gains, du: sphere.du }, sphere.sp, passed);
        run.log.push({
          type: "sphere",
          weaponId: aux.weaponId,
          level: aux.level,
          sp: sphere.sp,
          gains: sphere.gains,
          du: sphere.du,
          abilities: [...passed],
          after: after(at, before, { ...sphere.gains, du: sphere.du }),
          depth,
        });
      }
    }

    run.log.push({
      type: "state",
      weaponId: weapon.id,
      level: run.state.level,
      sp: run.state.sp,
      stats: { ...run.state.stats },
      du: run.state.du,
      abilities: [...run.state.abilities],
      start,
      depth,
    });

    const next = stages[i + 1];
    // A next stage on the same weapon continues it (an in-between step while the build-up waits).
    if (next && next.weaponId !== stage.weaponId) {
      const target = getWeapon(next.weaponId);
      if (!weapon.buildsUpTo.includes(target.id)) {
        run.errors.push(`${weapon.name} cannot build up to ${target.name}`);
        return;
      }
      // The kills a build-up needs are taken as made: a plan's chapters see to that.
      if (!canBuildUp(run.state, weapon, target, new Set(target.requiresKills))) {
        const short = statShortfalls(run.state.stats, target);
        const detail = STAT_KEYS.filter((k) => short[k])
          .map((k) => `${k} −${short[k]}`)
          .join(", ");
        run.errors.push(`${weapon.name} → ${target.name}: stats too low (${detail})`);
      }
      run.state = buildUp(run.state, target);
      run.cost.steps += 1;
      run.log.push({ type: "buildup", from: weapon.id, to: target.id, depth });
    }
  };
  stages.forEach((stage, i) => {
    onStage?.(i, "start");
    runOne(stage, i);
    onStage?.(i, "end");
  });
}

/**
 * A side weapon without what its last stage takes: bought, levelled and built up, not filled. What
 * a prepare step holds when the items go in later (`itemsHere` on the sphere).
 */
export function unfilled(recipe: Recipe): Recipe {
  const last = recipe.stages[recipe.stages.length - 1];
  return { ...recipe, stages: [...recipe.stages.slice(0, -1), { ...last, synths: [] }] };
}

export function simulateRecipe(
  recipe: Recipe,
  opts: SimOptions,
  depth = 1,
): Run & { state: WeaponState } {
  const first = getWeapon(recipe.stages[0].weaponId);
  const run: Run = {
    state: freshState(first),
    cost: { abs: 0, gilda: acquireGilda(recipe.acquire), steps: 1 },
    log: [{ type: "acquire", weaponId: first.id, acquire: recipe.acquire, depth }],
    errors: [],
  };
  runStages(run, recipe.stages, opts, depth);
  return run;
}

export function simulatePlan(
  start: WeaponState,
  plan: Plan,
  opts: SimOptions = defaultSimOptions,
): SimulationResult & { state: WeaponState } {
  const run: Run = { state: start, cost: { abs: 0, gilda: 0, steps: 0 }, log: [], errors: [] };
  const perStage: { errors: string[]; cost: Cost }[] = [];
  let mark = { errors: 0, cost: { ...run.cost } };
  if (plan.stages[0] && plan.stages[0].weaponId !== start.weaponId)
    run.errors.push("plan does not start with the start weapon");
  else
    runStages(run, plan.stages, opts, 0, (i, phase) => {
      if (phase === "start") mark = { errors: run.errors.length, cost: { ...run.cost } };
      else
        perStage[i] = {
          errors: run.errors.slice(mark.errors),
          cost: {
            abs: run.cost.abs - mark.cost.abs,
            gilda: run.cost.gilda - mark.cost.gilda,
            steps: run.cost.steps - mark.cost.steps,
          },
        };
    });
  return { state: run.state, cost: run.cost, log: run.log, errors: run.errors, stages: perStage };
}
