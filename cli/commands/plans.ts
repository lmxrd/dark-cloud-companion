// `cli plans`: the CLI's own planner, working backwards from the finished weapon (cli/planner/).
// Balanced plans on the route of plans.config.ts. So far it reports what the route needs (the
// backward pass); the plan itself comes next. `pnpm plans` keeps the solver.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCommand, UsageError } from "@stdx/cli";
import { names } from "@/lib/gamedata";
import { expandPlans, parsePlansConfig } from "../../scripts/planner/plans-config.ts";
import { plansConfig } from "../../scripts/planner/plans.config.ts";
import { routeNeeds, statTotal } from "../planner/needs.ts";
import { sphereDates } from "../planner/dates.ts";
import { needsReport } from "../planner/report.ts";

/** The Balanced plans that follow a fixed route, by final weapon. */
const balanced = () =>
  expandPlans(parsePlansConfig(plansConfig)).filter((s) => s.route && s.id.endsWith("/balanced"));

export const plans = defineCommand({
  name: "plans",
  description: "Plan a Balanced build of a final weapon, backwards from the finished weapon",
  examples: ["cli plans island-king", "cli plans island-king --out /tmp/plans"],
  args: [
    { name: "weapon", required: true, description: "The final weapon, by id (e.g. island-king)" },
  ],
  flags: {
    out: { type: "string", default: ".local/planner", description: "Where the reports go" },
  },
  async run({ args, flags, stdout }) {
    const spec = balanced().find((s) => s.targetId === args.weapon);
    if (!spec)
      throw new UsageError(
        `No Balanced plan with a route for '${args.weapon}'; the weapons are ${balanced()
          .map((s) => s.targetId)
          .join(", ")}`,
      );
    const needs = routeNeeds(spec.route!, spec.abilities);
    const title = `${names.weapons[spec.targetId] ?? spec.targetId} (Balanced)`;
    mkdirSync(flags.out, { recursive: true });
    const file = join(flags.out, `${spec.targetId}-needs.md`);
    writeFileSync(file, needsReport(title, needs, await sphereDates(spec.spBonus)));
    for (const w of needs.weapons)
      stdout(
        `${(names.weapons[w.weaponId] ?? w.weaponId).padEnd(16)} from ch. ${w.from}   at least ${statTotal(w.least)} stat points, room for ${statTotal(w.room)} more`,
      );
    stdout(`\n${needs.leastTotal} stat points at least. Report: ${file}`);
  },
});
