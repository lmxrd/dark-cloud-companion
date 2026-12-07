// Applies the guide-level finishing touches to the committed plans without solving them again:
// what `planResultToGuide` does after the solve (work steps without work dropped, the copies of
// one side weapon sharing their items tidily, side weapons levelled instead of given items for
// their build-ups where that is cheaper, each step at the point in its chapter where what it uses
// can be had). For when that finishing improves: the plans' builds
// stay as they are, only how they are written down changes.
//   pnpm plans:retouch            every committed plan
//   pnpm plans:retouch <key>…     these plans
//   --check                       say what would change, write nothing
// A plan is only rewritten when the simulator gives the same build as before: the same end
// weapon and stats, no errors, and no more ABS or gilda (or, where side weapons are levelled
// instead of given items, less by the story's weights: a little more ABS for less gilda).
import { writeFileSync } from "node:fs";
import { assemblePlans } from "../../integrations/plans.ts";
import { deriveBuild, problems } from "../../src/lib/guide/derive.ts";
import { dropIdleSteps } from "../../src/lib/guide/idle.ts";
import { levelsForItems, weightedCost } from "../../src/lib/guide/levels.ts";
import { placeOnSections } from "../../src/lib/guide/sections.ts";
import { tidySpheres } from "../../src/lib/guide/tidy.ts";
import type { Guide } from "../../src/lib/guide/types.ts";
import { planPath, readPlanFiles } from "./plan-files.ts";

const args = process.argv.slice(2);
const check = args.includes("--check");
const keys = args.filter((a) => a.includes("/"));

const problemsOf = (g: Guide) => problems(deriveBuild(g));
const sideWeapons = (g: Guide) =>
  JSON.stringify(g.steps.map((s) => (s.build?.synths ?? []).filter((u) => u.kind === "sphere")));

let changed = 0;
for (const file of readPlanFiles()) {
  if (keys.length && !keys.includes(file.spec ?? "")) continue;
  const before = file.guide;
  // (Plans that follow the story are the ones whose side weapons were tidied when they were made.)
  const story = before.steps.some((s) => s.sectionId);
  const after = placeOnSections(
    dropIdleSteps(story ? levelsForItems(tidySpheres(before)) : before),
  );
  if (JSON.stringify(after) === JSON.stringify(before)) continue;
  const a = deriveBuild(before);
  const b = deriveBuild(after);
  const same =
    JSON.stringify(b.final) === JSON.stringify(a.final) &&
    ((b.total.abs <= a.total.abs + 0.5 && b.total.gilda <= a.total.gilda) ||
      weightedCost(after, b) < weightedCost(before, a));
  if (!same || problemsOf(after) > problemsOf(before)) {
    console.log(
      `  ${file.spec ?? before.id}: the retouched guide is not the same build; left as it is`,
    );
    continue;
  }
  changed++;
  const steps = before.steps.length - after.steps.length;
  console.log(
    `  ${file.spec ?? before.id}: ${[
      steps ? `${steps} step${steps > 1 ? "s" : ""} without work dropped` : "",
      sideWeapons(after) !== sideWeapons(before)
        ? "side weapons' items shared out again or levels for items"
        : "",
      JSON.stringify(after.steps.map((s) => s.sectionId)) !==
      JSON.stringify(before.steps.map((s) => s.sectionId))
        ? "steps placed later in their chapter"
        : "",
    ]
      .filter(Boolean)
      .join(", ")}`,
  );
  if (!check)
    writeFileSync(planPath(before.id), JSON.stringify({ ...file, guide: after }, null, 2) + "\n");
}
console.log(`plans retouched: ${changed}${check ? " (not written: --check)" : ""}`);
if (!check && changed) assemblePlans();
