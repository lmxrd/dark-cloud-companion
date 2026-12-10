// `cli plans combined`: how well the Balanced plans combine (cli/planner/combined.ts), the first check of
// a planner change or a plan run (docs/planning.md, "Judging a plan run").
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCommand } from "@stdx/cli";
import { PLANS_DIR } from "../../integrations/plans.ts";
import type { PlanFile } from "../../scripts/planner/plan-files.ts";
import { combinedReport, measureSets } from "../planner/combined.ts";

export const combined = defineCommand({
  name: "combined",
  description:
    "Fit every set of the Balanced plans together as Combine plans does, and count how many fit the story",
  examples: [
    "cli plans combined",
    "cli plans combined --from .local/run --json .local/run/sets.json",
  ],
  flags: {
    from: {
      type: "string",
      description: "A folder of plan files to measure (default: the built-in plans)",
    },
    json: { type: "string", description: "Also write every set's numbers to this file" },
  },
  run({ flags, stdout, stderr }) {
    const dir = flags.from ?? PLANS_DIR;
    const plans = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as PlanFile)
      // Flamingo's plan is the way up to a club, not a weapon used through the story.
      .filter((p) => p.variant === "balanced" && p.guide.build?.weaponId !== "turkey")
      .map((p) => p.guide);
    const sets = measureSets(plans, (done, total) => {
      if (done % 100 === 0) stderr(`${done} of ${total} sets`);
    });
    stdout(`${plans.length} Balanced plans from ${dir}, ${sets.length} sets\n`);
    stdout(combinedReport(sets));
    if (flags.json) writeFileSync(flags.json, JSON.stringify(sets));
  },
});
