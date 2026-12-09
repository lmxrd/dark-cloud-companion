// `georama plans`: generates the built-in plans (scripts/planner/plans.config.ts), as `pnpm plans`.
import { defineCommand, UsageError } from "@stdx/cli";
import { generatePlans, planKeys } from "../../scripts/planner/generate.ts";

/** A whole number of at least 1 from a flag, or undefined when the flag isn't given. */
function count(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1)
    throw new UsageError(`--${flag} must be a whole number of at least 1`);
  return n;
}

export const plans = defineCommand({
  name: "plans",
  description:
    "Generate the built-in plans: solve them, keep each one's best run and write it when it beats the committed plan",
  examples: [
    "georama plans",
    "georama plans island-king/balanced",
    "georama plans island-king/balanced --replace --jobs 2",
    "georama plans --all --runs 1",
  ],
  args: [
    {
      name: "plans",
      variadic: true,
      description: "The plans to solve, as <target>/<variant>; none: those without a file",
    },
  ],
  flags: {
    all: { type: "boolean", description: "Solve every configured plan" },
    new: {
      type: "boolean",
      description: "Solve them as new guides (new ids), keeping the old ones as standalone guides",
    },
    replace: {
      type: "boolean",
      description: "Keep the ids but don't compare with the committed plans",
    },
    runs: {
      type: "string",
      description: "At most this many runs of a plan (default: every cut layout it has)",
    },
    jobs: { type: "string", default: "4", description: "Solves at once" },
  },
  async run({ args, flags }) {
    const unknown = (args.plans ?? []).filter((k) => !planKeys().includes(k));
    if (unknown.length)
      throw new UsageError(
        `Unknown plan${unknown.length > 1 ? "s" : ""} ${unknown.join(", ")}; the plans are ${planKeys().join(", ")}`,
      );
    await generatePlans({
      keys: args.plans,
      all: flags.all,
      fresh: flags.new,
      replace: flags.replace,
      runs: count(flags.runs, "runs"),
      jobs: count(flags.jobs, "jobs"),
    });
    // generatePlans sets the exit code when a plan got no valid new plan.
    return typeof process.exitCode === "number" ? process.exitCode : 0;
  },
});
