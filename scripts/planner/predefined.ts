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
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { assemblePlans, PLANS_DIR, ROOT } from "../../integrations/plans.ts";
import { plansConfig } from "./plans.config.ts";
import { expandPlans, parsePlansConfig, type PlanSpec } from "./plans-config.ts";
import { planOne } from "./plan-one.ts";
import { newGuideId, planPath, readPlanFiles, type PlanFile } from "./plan-files.ts";
import { compareScores, scoreAll, scoreText } from "./plan-score.ts";
import type { Guide } from "../../src/lib/guide/types.ts";
import { cutLayouts } from "../../src/lib/planner/parts.ts";
import type { SavedSolution } from "../../src/lib/planner/plan.ts";

const specs = expandPlans(parsePlansConfig(plansConfig));
/** A plan's runs: one for each way of cutting its route into parts, or the one solve. */
const layoutsOf = (spec: PlanSpec): (number[] | undefined)[] =>
  spec.flow === "progression" && spec.route ? cutLayouts(spec.route) : [undefined];
const layoutText = (spec: PlanSpec, cuts: number[] | undefined) =>
  !cuts ? "" : cuts.length ? ` cut at ${cuts.map((i) => spec.route![i]).join(", ")}` : " uncut";
const fileFor = (key: string) => readPlanFiles().find((p) => p.spec === key);
const write = (file: PlanFile) =>
  writeFileSync(planPath(file.guide.id), JSON.stringify(file, null, 2) + "\n");

/** A run's candidate file: <out>/<key with / as __>@<run>.json holding the guide. */
const candidatePath = (out: string, key: string, run: number) =>
  join(out, `${key.replace("/", "__")}@${run}.json`);
/** Why a run gave no candidate, next to where its candidate would be. */
const failurePath = (out: string, key: string, run: number) =>
  candidatePath(out, key, run).replace(/\.json$/, ".failed.txt");

/** Worker: solves the given runs ("<key>@<run>") and writes each candidate guide to `out`. */
async function worker(tasks: string[], out: string) {
  for (const task of tasks) {
    const [key, run] = task.split("@");
    const spec = specs.find((s) => s.id === key)!;
    const t0 = Date.now();
    try {
      const cuts = layoutsOf(spec)[Number(run)];
      // One solve starts from the committed plan's solver values (a fresh guide with --new has
      // none); parts solve to the end too quickly to need a start.
      const { guide, log, result } = await planOne(
        spec,
        undefined,
        cuts?.length ? undefined : fileFor(key)?.solution,
        cuts,
      );
      writeFileSync(
        candidatePath(out, key, Number(run)),
        JSON.stringify({ guide, solution: result.solution }),
      );
      console.log(
        `  ${key} run ${run}${layoutText(spec, cuts)}: ${log} (${((Date.now() - t0) / 1000).toFixed(1)}s)`,
      );
    } catch (err) {
      // Reported at the end too (see `main`): a failed run must not pass unnoticed in a long log.
      writeFileSync(failurePath(out, key, Number(run)), String(err));
      console.log(`  ${key} run ${run}: failed (${String(err)})`);
    }
  }
}

/**
 * Runs this script as a worker process for the given runs (`main` gives it one at a time). A
 * worker that dies (out of memory, a crash in the solver) resolves with what went wrong, and its
 * runs without a candidate are reported as failed.
 */
function runWorker(tasks: string[], out: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const child = spawn(
      "pnpm",
      [
        "exec",
        "vite-node",
        "--config",
        "vitest.config.ts",
        "scripts/planner/predefined.ts",
        "--worker",
        tasks.join(","),
        out,
      ],
      { stdio: "inherit", cwd: ROOT },
    );
    child.on("error", (err) => resolve(`could not start (${String(err)})`));
    child.on("exit", (code, signal) =>
      resolve(code === 0 ? undefined : `stopped with ${signal ?? `exit code ${code}`}`),
    );
  });
}

async function main(args: string[]) {
  const fresh = args.includes("--new");
  const replace = args.includes("--replace");
  const runsAt = args.indexOf("--runs");
  const maxRuns = runsAt >= 0 ? Math.max(1, Number(args[runsAt + 1]) || 1) : Infinity;
  const runsOf = (spec: PlanSpec) => Math.min(maxRuns, layoutsOf(spec).length);
  const jobsAt = args.indexOf("--jobs");
  const jobs = jobsAt >= 0 ? Math.max(1, Number(args[jobsAt + 1]) || 1) : 4;
  const keys = args.filter(
    (a, i) => !a.startsWith("--") && args[i - 1] !== "--runs" && args[i - 1] !== "--jobs",
  );
  const unknown = keys.filter((k) => !specs.some((s) => s.id === k));
  if (unknown.length)
    throw new Error(
      `unknown plan(s): ${unknown.join(", ")} (configured: ${specs.map((s) => s.id).join(", ")})`,
    );
  const todo = args.includes("--all")
    ? specs
    : keys.length
      ? specs.filter((s) => keys.includes(s.id))
      : specs.filter((s) => !fileFor(s.id));

  // New guides: the current ones stay as standalone guides (no longer tied to the config entry).
  if (fresh)
    for (const s of todo) {
      const old = fileFor(s.id);
      if (old) write({ name: old.name, guide: old.guide });
    }

  const began = Date.now();
  if (todo.length) {
    const tasks = todo.flatMap((s) =>
      Array.from({ length: runsOf(s) }, (_, run) => `${s.id}@${run}`),
    );
    // Each worker loads its own solver (~100 MB); leave a core for the rest of the machine.
    const workers = Math.max(1, Math.min(tasks.length, availableParallelism() - 1, jobs));
    console.log(
      `predefined plans: ${todo.length} plans, ${tasks.length} runs on ${workers} processes`,
    );
    const out = mkdtempSync(join(tmpdir(), "dcc-plans-"));
    const failed: string[] = [];
    const without: string[] = [];

    // Keeps the best of a plan's runs and the committed plan. Called as soon as the plan's last
    // run ends, so a long generation that is cut short has written the plans it finished.
    const settle = (spec: PlanSpec) => {
      const current = fresh ? undefined : fileFor(spec.id);
      const candidates: { label: string; guide: Guide; solution?: SavedSolution }[] = [];
      if (current && !replace)
        candidates.push({ label: "committed", guide: current.guide, solution: current.solution });
      for (let run = 0; run < runsOf(spec); run++) {
        const path = candidatePath(out, spec.id, run);
        if (existsSync(path))
          candidates.push({
            label: `run ${run + 1}${layoutText(spec, layoutsOf(spec)[run])}`,
            ...(JSON.parse(readFileSync(path, "utf8")) as {
              guide: Guide;
              solution?: SavedSolution;
            }),
          });
      }
      const scored = scoreAll(candidates, spec);
      scored.sort((a, b) => compareScores(a.score, b.score));
      console.log(`  ${spec.id}:`);
      for (const c of scored) console.log(`    ${c.label.padEnd(9)} ${scoreText(c.score)}`);
      const best = scored[0];
      // A plan every run of which failed or was invalid has nothing new: say so at the end.
      if (!scored.some((c) => c.label !== "committed" && !c.score.problems.length))
        without.push(spec.id);
      if (!best || best.label === "committed") {
        console.log(`    → ${best ? "keeps the committed plan" : "no plan"}`);
        return;
      }
      if (best.score.problems.length) {
        console.log("    → no valid plan; nothing written");
        return;
      }
      const guide = best.guide;
      guide.id = current?.guide.id ?? newGuideId(spec.targetId, guide);
      mkdirSync(PLANS_DIR, { recursive: true });
      write({
        name: guide.title,
        spec: spec.id,
        guide,
        ...(best.solution ? { solution: best.solution } : {}),
      });
      console.log(`    → ${best.label} written as ${guide.id}`);
    };

    // The runs wait in one queue, a plan after the other, and each process takes the next when it
    // is free (a process a run: starting one costs a few seconds, a run takes minutes), so none
    // idles while another still has a list. A run that dies takes nothing else with it.
    const left = new Map(todo.map((s) => [s.id, runsOf(s)]));
    let next = 0;
    const takeRuns = async () => {
      while (next < tasks.length) {
        const task = tasks[next++];
        const [key, run] = task.split("@");
        const died = await runWorker([task], out);
        // A run that gave no candidate, with the reason: its own error, or its process's end.
        if (!existsSync(candidatePath(out, key, Number(run)))) {
          const own = failurePath(out, key, Number(run));
          const why = existsSync(own)
            ? readFileSync(own, "utf8")
            : `its process ${died ?? "ended without solving it"}`;
          failed.push(`${key} run ${Number(run) + 1}: ${why}`);
        }
        left.set(key, left.get(key)! - 1);
        if (left.get(key) === 0) settle(todo.find((s) => s.id === key)!);
      }
    };
    await Promise.all(Array.from({ length: workers }, takeRuns));
    rmSync(out, { recursive: true, force: true });
    console.log(`predefined plans: done in ${((Date.now() - began) / 1000).toFixed(1)}s`);
    if (failed.length) {
      console.log(`\n${failed.length} of ${tasks.length} runs failed:`);
      for (const f of failed) console.log(`  ${f}`);
    }
    if (without.length) {
      console.log(`\nNo valid new plan for: ${without.join(", ")}`);
      // The files that could be written are; the exit code says the run was not complete.
      process.exitCode = 1;
    }
  } else console.log("predefined plans: every configured plan has a file");

  const standalone = readPlanFiles().filter((p) => !p.spec || !specs.some((s) => s.id === p.spec));
  if (standalone.length)
    console.log(
      `standalone guides (kept, not re-solved): ${standalone.map((p) => p.guide.id).join(", ")}`,
    );
  assemblePlans();
}

const workerAt = process.argv.indexOf("--worker");
if (workerAt >= 0) await worker(process.argv[workerAt + 1].split(","), process.argv[workerAt + 2]);
else await main(process.argv.slice(2));
