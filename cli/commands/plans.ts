// `cli plans`: the weapon plans. `make` plans a weapon (the planner), `compare`, `combined` and
// `baseline` measure plans for judging a plan run, `tree` shows a plan.
import { defineCommand } from "@stdx/cli";
import { baseline } from "./baseline.ts";
import { combined } from "./combined.ts";
import { compare } from "./compare.ts";
import { make } from "./make.ts";
import { tree } from "./tree.ts";

export const plans = defineCommand({
  name: "plans",
  description: "Weapon plans: make them, measure them, show them",
  commands: [make, compare, combined, baseline, tree],
});
