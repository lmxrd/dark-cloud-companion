// Generates the predefined plans (built-in guides), configured in scripts/planner/plans.config.ts.
// Each plan is committed as data/generated/plans/<guide id>.json ({ name, spec, guide, solution }; see
// plan-files.ts). Plans are solved only when asked: a generated plan is reviewed, committed and
// from then on independent of the code (builds and tests only assemble the files, see
// integrations/plans.ts). Re-generating a plan keeps its guide id.
//   pnpm plans                        solve the configured plans that have no file yet
//   pnpm plans <target>/<variant>…    re-solve these plans (same guide ids)
//   pnpm plans <key>… --new           solve them as new guides (new ids) alongside the old ones,
//                                     which are kept as standalone guides
//   pnpm plans --all                  re-solve every configured plan
//   --runs <n>                        at most n runs of a plan (default: every cut layout it has)
//   --jobs <n>                        solves at once (default 4): a solve sharing the machine gets
//                                     less done in its time limit
//   --replace                         keep the ids but don't compare with the committed plans
//                                     (after a change of settings, to take the new runs' best)
// A story plan on a fixed route is solved in parts, once for each way of cutting the route
// (planner/parts.ts: no layout is best for every weapon); any other plan is solved once. The runs
// and the committed plan are compared (plan-score.ts: valid, then for story plans the least story
// cost, then earliest finish, least effort, least ABS, earliest pace, least gilda) and the
// committed file only changes when a run is better.
// The runs wait in one queue and are solved in parallel worker processes (the script runs itself
// with --worker, a process a run); a plan's file is written as soon as its last run ends.
// Failed runs are listed again at the end, and the script exits with code 1 when a plan got no
// valid new plan at all (the plans that could be written still are).
import { generatePlans, worker } from "./generate.ts";
import { setupScriptLogging } from "../log.ts";

await setupScriptLogging();

const args = process.argv.slice(2);
const workerAt = args.indexOf("--worker");
if (workerAt >= 0) await worker(args[workerAt + 1].split(","), args[workerAt + 2]);
else {
  const value = (flag: string) => {
    const at = args.indexOf(flag);
    return at >= 0 ? Number(args[at + 1]) || 1 : undefined;
  };
  await generatePlans({
    keys: args.filter(
      (a, i) => !a.startsWith("--") && args[i - 1] !== "--runs" && args[i - 1] !== "--jobs",
    ),
    all: args.includes("--all"),
    fresh: args.includes("--new"),
    replace: args.includes("--replace"),
    runs: value("--runs"),
    jobs: value("--jobs"),
  });
}
