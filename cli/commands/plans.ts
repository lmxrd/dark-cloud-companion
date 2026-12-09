// `georama plans`: the built-in plans (scripts/planner/plans.config.ts).
import { defineCommand } from "@stdx/cli";
import { expandPlans, parsePlansConfig } from "../../scripts/planner/plans-config.ts";
import { plansConfig } from "../../scripts/planner/plans.config.ts";

const list = defineCommand({
  name: "list",
  description: "List the configured built-in plans",
  examples: ["georama plans list", "georama plans list island-king"],
  args: [{ name: "target", description: "Only the plans for this final weapon" }],
  run({ args, stdout }) {
    const specs = expandPlans(parsePlansConfig(plansConfig));
    for (const spec of specs)
      if (!args.target || spec.targetId === args.target) stdout(`${spec.id}  ${spec.label}`);
  },
});

export const plans = defineCommand({
  name: "plans",
  description: "The built-in weapon plans",
  helpOnEmpty: true,
  commands: [list],
});
