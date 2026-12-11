// `cli plans combined`: how well the Balanced plans combine (cli/planner/combined.ts), the first check of
// a planner change or a plan run (docs/planning.md, "Judging a plan run").
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCommand } from "@stdx/cli";
import { PLANS_DIR } from "../../integrations/plans.ts";
import type { PlanFile } from "../../scripts/planner/plan-files.ts";
import { combinedReport, MEASURE_GRIND, measureSets } from "../planner/combined.ts";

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
    grind: {
      type: "string",
      description:
        "The grinding allowed in every chapter, in percent of what the story pays (default: 10; the app's default is 30)",
    },
  },
  run({ flags, stdout, stderr }) {
    const dir = flags.from ?? PLANS_DIR;
    const plans = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as PlanFile)
      .filter((p) => p.variant === "balanced")
      .map((p) => p.guide);
    const grind = flags.grind === undefined ? MEASURE_GRIND : Number(flags.grind) / 100;
    if (!(grind >= 0)) throw new Error(`--grind must be a percentage, not ${flags.grind}`);
    const sets = measureSets(
      plans,
      (done, total) => {
        if (done % 100 === 0) stderr(`${done} of ${total} sets`);
      },
      grind,
    );
    stdout(`${plans.length} Balanced plans from ${dir}, ${sets.length} sets\n`);
    stdout(combinedReport(sets));
    if (flags.json) writeFileSync(flags.json, JSON.stringify(sets));
  },
});
