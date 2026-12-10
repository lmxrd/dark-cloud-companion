// Applies the guide-level finishing touches to the committed plans without solving them again:
// what `planResultToGuide` does after the solve (work steps without work dropped, the copies of
// one side weapon sharing their items tidily, side weapons levelled instead of given items for
// their build-ups where that is cheaper, each step at the point in its chapter where what it uses
// can be had, and what of a step can be had earlier in its chapter split into a step there). For when that finishing improves: the plans' builds
// stay as they are, only how they are written down changes.
//   pnpm plans:retouch            every committed plan
//   pnpm plans:retouch <key>…     these plans
//   --check                       say what would change, write nothing
// A plan is only rewritten when the simulator gives the same build as before: the same end
// weapon and stats, no errors, and no more ABS or gilda (or, where side weapons are levelled
// instead of given items, less by the story's weights: a little more ABS for less gilda).
import { writeFileSync } from "node:fs";
import { assemblePlans } from "../../integrations/plans.ts";
import { deriveBuild, problems, type DerivedBuild } from "../../src/lib/guide/derive.ts";
import { dropIdleSteps } from "../../src/lib/guide/idle.ts";
import { levelsForItems, weightedCost } from "../../src/lib/guide/levels.ts";
import { placeOnSections } from "../../src/lib/guide/sections.ts";
import { splitWithinChapters, type SplitBudget } from "../../src/lib/guide/split.ts";
import { tidySpheres } from "../../src/lib/guide/tidy.ts";
import type { Guide } from "../../src/lib/guide/types.ts";
import { planKey, planPath, readPlanFiles } from "./plan-files.ts";
import { plansConfig } from "./plans.config.ts";
import { expandPlans, parsePlansConfig } from "./plans-config.ts";
import { setupScriptLogging } from "../log.ts";

await setupScriptLogging();

const args = process.argv.slice(2);
const check = args.includes("--check");
const keys = args.filter((a) => a.includes("/"));

const problemsOf = (g: Guide) => problems(deriveBuild(g));
// (Side weapons as a whole: a step split in two keeps them, only in two steps.)
const sideWeapons = (g: Guide) =>
  JSON.stringify(
    g.steps
      .flatMap((s) => (s.build?.synths ?? []).filter((u) => u.kind === "sphere"))
      .map((u) => JSON.stringify(u))
      .sort(),
  );
/** The same end weapon and stats (abilities in any order: a split may bring them in another). */
const sameEnd = (a: DerivedBuild["final"], b: DerivedBuild["final"]) =>
  JSON.stringify(a && { ...a, abilities: [...a.abilities].sort() }) ===
  JSON.stringify(b && { ...b, abilities: [...b.abilities].sort() });

const specs = expandPlans(parsePlansConfig(plansConfig));
let changed = 0;
for (const file of readPlanFiles()) {
  const key = planKey(file);
  if (keys.length && !keys.includes(key ?? "")) continue;
  const before = file.guide;
  // (Plans that follow the story are the ones whose side weapons were tidied when they were made.)
  const story = before.steps.some((s) => s.sectionId);
  const placed = placeOnSections(
    dropIdleSteps(story ? levelsForItems(tidySpheres(before)) : before),
  );
  // With the same budget as when the plan was made (its spec's grinding).
  const spec = specs.find((s) => s.id === key);
  const budget: SplitBudget | undefined =
    story && spec?.flow === "progression"
      ? {
          absGrindShare: spec.progression.absGrindShare ?? spec.progression.grindShare,
          gildaGrindShare: spec.progression.gildaGrindShare ?? spec.progression.grindShare,
          ...(spec.progression.coinsFrom ? { coinsFrom: spec.progression.coinsFrom } : {}),
        }
      : undefined;
  const after = budget ? splitWithinChapters(placed, budget) : placed;
  if (JSON.stringify(after) === JSON.stringify(before)) continue;
  const a = deriveBuild(before);
  const b = deriveBuild(after);
  const same =
    sameEnd(a.final, b.final) &&
    ((b.total.abs <= a.total.abs + 0.5 && b.total.gilda <= a.total.gilda) ||
      weightedCost(after, b) < weightedCost(before, a));
  if (!same || problemsOf(after) > problemsOf(before)) {
    console.log(`  ${key ?? before.id}: the retouched guide is not the same build; left as it is`);
    continue;
  }
  changed++;
  const steps = before.steps.length - placed.steps.length;
  const splits = after.steps.length - placed.steps.length;
  console.log(
    `  ${key ?? before.id}: ${[
      steps ? `${steps} step${steps > 1 ? "s" : ""} without work dropped` : "",
      sideWeapons(after) !== sideWeapons(before)
        ? "side weapons' items shared out again or levels for items"
        : "",
      JSON.stringify(after.steps.map((s) => s.sectionId)) !==
      JSON.stringify(before.steps.map((s) => s.sectionId))
        ? "steps placed later in their chapter"
        : "",
      splits ? `${splits} step${splits > 1 ? "s" : ""} split off within their chapter` : "",
    ]
      .filter(Boolean)
      .join(", ")}`,
  );
  if (!check)
    writeFileSync(planPath(before.id), JSON.stringify({ ...file, guide: after }, null, 2) + "\n");
}
console.log(`plans retouched: ${changed}${check ? " (not written: --check)" : ""}`);
if (!check && changed) assemblePlans();
