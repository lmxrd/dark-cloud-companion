// `cli plans tree`: plans as trees of chapters, steps and side weapons (cli/planner/tree.ts).
import { defineCommand } from "@stdx/cli";
import { planTrees } from "../planner/tree.ts";

export const tree = defineCommand({
  name: "tree",
  description: "Show plans as trees: chapters, steps, and the side weapons each step synths",
  examples: [
    "cli plans tree island-king/balanced",
    "cli plans tree --summary",
    "cli plans tree --file .local/run/island-king-42c60d.json",
  ],
  args: [
    {
      name: "plans",
      variadic: true,
      description: "The plans to show, as <target>/<variant> (default: every committed plan)",
    },
  ],
  flags: {
    summary: { type: "boolean", description: "One line per plan instead of the tree" },
    file: {
      type: "string",
      description: "Plan files from anywhere (a run kept aside), comma-separated",
    },
  },
  run({ args, flags, stdout }) {
    const files = flags.file?.split(",").filter(Boolean);
    planTrees({ keys: args.plans, ...(files ? { files } : {}), summary: flags.summary }, stdout);
  },
});
