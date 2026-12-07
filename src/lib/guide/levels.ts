// Levels instead of items on the way to a side weapon. A side weapon built up from a cheaper one
// (a True Battle Wrench from a Battle Wrench) may meet that build-up with items or with more levels.
// A story solve stops within a little of its proven bound (`STORY_GAP`), and choices that small
// can be left the dearer way: Five-Star Armlet's Balanced plan bought 2 Knight Boots in chapter 3
// for a Battle Wrench +1 where levelling it to +3 cost less than half as much by the plan's own
// weights (80 ABS: 163 units, against 400 gilda: 368). This finds those on the finished guide.
import { effortWeights, gildaWeights, STORY_RULES } from "@/lib/planner/plan";
import { simulateRecipe } from "@/lib/planner/simulate";
import type { Recipe, SynthUse } from "@/lib/planner/types";
import { deriveBuild, type DerivedBuild } from "./derive";
import { asStrong } from "./tidy";
import type { Guide } from "./types";

/** How far a side weapon on the way is levelled at most (the story's cap for weapons on the way). */
const MAX_LEVEL = STORY_RULES.levelCap;

/**
 * What a build costs by the weights a story plan is solved with: each step's ABS by the effort of
 * earning it in the step's chapter, its gilda by what a gilda is worth there.
 */
export function weightedCost(guide: Guide, derived: DerivedBuild = deriveBuild(guide)): number {
  let sum = 0;
  for (const step of guide.steps) {
    const cost = derived.steps.get(step.id)?.cost;
    if (!cost) continue;
    const c = Math.min(8, Math.max(1, Number(step.chapterId) || 8));
    sum += cost.abs * effortWeights[c] + cost.gilda * gildaWeights[c] * STORY_RULES.gildaCost;
  }
  return sum;
}

/**
 * The recipe with the items of one stage before a build-up taken out and that stage levelled until
 * the build-up can be made again; undefined when levels can't make up for them (items that give
 * more than Attack) or the stage has none.
 */
function withLevels(recipe: Recipe, at: number, spBonus: number): Recipe | undefined {
  const stage = recipe.stages[at];
  if (!stage.synths.some((s) => s.kind === "item")) return undefined;
  for (let level = stage.levelTo + 1; level <= MAX_LEVEL; level++) {
    const stages = recipe.stages.map((s, n) =>
      n === at ? { ...s, levelTo: level, synths: s.synths.filter((x) => x.kind !== "item") } : s,
    );
    const next = { ...recipe, stages };
    if (!simulateRecipe(next, { spBonus }).errors.length) return next;
  }
  return undefined;
}

/**
 * Swaps the items a side weapon takes before its own build-up for levels wherever that leaves the
 * build at least as strong at every step and costs less by the plan's weights. The last stage of a
 * side weapon (what it carries) is never touched.
 */
export function levelsForItems(guide: Guide): Guide {
  if (!guide.build) return guide;
  const spBonus = guide.build.spBonus;
  const before = deriveBuild(guide);
  let best = guide;
  let bestCost = weightedCost(guide, before);
  guide.steps.forEach((step, si) => {
    if (!step.build) return;
    (step.build.synths as SynthUse[]).forEach((s, at) => {
      // (Side weapons made ahead of time are in two steps, the prepare step and the one that synths
      // them: left alone, so the two stay the same weapon.)
      if (s.kind !== "sphere" || s.itemsHere || s.prepared) return;
      for (let n = 0; n < s.recipe.stages.length - 1; n++) {
        const here = best.steps[si].build!.synths[at] as Extract<SynthUse, { kind: "sphere" }>;
        const recipe = withLevels(here.recipe, n, spBonus);
        if (!recipe) continue;
        const synths = [...(best.steps[si].build!.synths as SynthUse[])];
        synths[at] = { ...here, recipe };
        const steps = [...best.steps];
        steps[si] = { ...steps[si], build: { ...steps[si].build!, synths } };
        const next = { ...best, steps };
        const derived = deriveBuild(next);
        const cost = weightedCost(next, derived);
        if (cost < bestCost && asStrong(derived, before)) {
          best = next;
          bestCost = cost;
        }
      }
    });
  });
  return best;
}
