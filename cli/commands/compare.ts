// `cli plans compare`: plan files against the ones they would replace (cli/planner/compare.ts), for
// reviewing a plan run before committing it (docs/planning.md, "Judging a plan run").
import { defineCommand } from "@stdx/cli";
import { comparePlans } from "../planner/compare.ts";

export const compare = defineCommand({
  name: "compare",
  description:
    "Compare plan files with the ones they would replace: cost, effort, strength by chapter, abilities",
  examples: [
    "cli plans compare",
    "cli plans compare island-king/balanced",
    "cli plans compare --against main",
    "cli plans compare --from .local/run",
  ],
  args: [
    {
      name: "plans",
      variadic: true,
      description: "Only these plans, as <target>/<variant> (default: every changed plan)",
    },
  ],
  flags: {
    against: {
      type: "string",
      description: "The commit or branch to compare the working tree's plans with (default HEAD)",
    },
    from: {
      type: "string",
      description: "A folder of plan files (a run kept aside) to compare with the working tree's",
    },
    all: { type: "boolean", description: "Show the unchanged plans too" },
  },
  run({ args, flags, stdout }) {
    comparePlans(
      {
        keys: args.plans,
        ...(flags.against ? { against: flags.against } : {}),
        ...(flags.from ? { from: flags.from } : {}),
        all: flags.all,
      },
      stdout,
    );
  },
});
