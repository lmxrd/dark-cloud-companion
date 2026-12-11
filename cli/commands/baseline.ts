// `cli plans baseline`: every plan beside JungleJim's recipe for its weapon (cli/planner/baseline.ts).
import { defineCommand } from "@stdx/cli";
import { baselineReport } from "../planner/baseline.ts";

export const baseline = defineCommand({
  name: "baseline",
  description: "Set every plan beside JungleJim's recipe for its weapon",
  examples: ["cli plans baseline", "cli plans baseline island-king grade-zero"],
  args: [
    {
      name: "weapons",
      variadic: true,
      description: "Only these weapons, by id (default: every weapon with a JungleJim plan)",
    },
  ],
  run({ args, stdout }) {
    baselineReport(args.weapons, stdout);
  },
});
