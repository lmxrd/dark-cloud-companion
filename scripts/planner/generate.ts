// Generating the predefined plans: the work behind `pnpm plans` (predefined.ts) and `pnpm cli
// plans` (cli/). See predefined.ts for what it does.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { assemblePlans, PLANS_DIR, ROOT } from "../../integrations/plans.ts";
import { plansConfig } from "./plans.config.ts";
import { expandPlans, parsePlansConfig, type PlanSpec } from "./plans-config.ts";
import { layoutsOf, planOne } from "./plan-one.ts";
import { newGuideId, planPath, readPlanFiles, type PlanFile } from "./plan-files.ts";
import { compareScores, scoreAll, scoreText } from "./plan-score.ts";
import type { Guide } from "../../src/lib/guide/types.ts";
import type { SavedSolution } from "../../src/lib/planner/plan.ts";

const specs = expandPlans(parsePlansConfig(plansConfig));
/** The configured plans' keys (`<target>/<variant>`). */
export const planKeys = () => specs.map((s) => s.id);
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
export async function worker(tasks: string[], out: string) {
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

/** What to generate (see the options at the top of predefined.ts). */
export interface GenerateOptions {
  /** The plans to solve (`<target>/<variant>`); none: those without a file (or every one with `all`). */
  keys?: string[];
  all?: boolean;
  /** As new guides (new ids), keeping the old ones as standalone guides. */
  fresh?: boolean;
  /** Keep the ids but don't compare with the committed plans. */
  replace?: boolean;
  /** At most this many runs of a plan (default: every cut layout it has). */
  runs?: number;
  /** Solves at once (default 4). */
  jobs?: number;
}

/** Solves the plans `options` asks for, writes the better ones and assembles plans.json. */
export async function generatePlans(options: GenerateOptions = {}) {
  const fresh = !!options.fresh;
  const replace = !!options.replace;
  const maxRuns = options.runs !== undefined ? Math.max(1, options.runs) : Infinity;
  const runsOf = (spec: PlanSpec) => Math.min(maxRuns, layoutsOf(spec).length);
  const jobs = Math.max(1, options.jobs ?? 4);
  const keys = options.keys ?? [];
  const unknown = keys.filter((k) => !specs.some((s) => s.id === k));
  if (unknown.length)
    throw new Error(
      `unknown plan(s): ${unknown.join(", ")} (configured: ${specs.map((s) => s.id).join(", ")})`,
    );
  const todo = options.all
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
