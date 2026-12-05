// Compares the built-in plans at several solver time limits, solved as the generator solves them
// (predefined.ts): a story plan on a pinned route once for each way of cutting it into parts (a
// run), any other plan once, a process a run and --jobs at once. For each plan and limit the best
// run by score (plan-score.ts) is the plan a generation would keep. Nothing is written to
// data/generated/plans.
//   --limits 300,150        the limits to compare, in seconds per part (default 300,150)
//   --plans <key>,<key>…    only these plans (<target>/<variant>)
//   --variant <id>          only this variant of every plan (balanced, earliest, gilda-max)
//   --jobs <n>              runs at once (default 4): a solve sharing the machine gets less done
//   --out <file>            each finished run is appended here as a line of JSON; a run already
//                           in the file is not solved again, so a long comparison can be stopped
//                           and continued, or added to plan by plan
// The table has, for each plan and limit, the best run's story cost (ABS for a plan outside the
// story), how far the plan's worst valid run is above it, the solving time of all its runs and how
// many of their solves ran into the limit.
// Run: pnpm exec vite-node --config vitest.config.ts scripts/planner/bench-time-limits.ts [options]
// Solves are judged by wall clock: run on a quiet machine, and no more jobs than fast cores.
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { ROOT } from "../../integrations/plans.ts";
import { cutLayouts } from "../../src/lib/planner/parts.ts";
import { plansConfig } from "./plans.config.ts";
import { expandPlans, parsePlansConfig, type PlanSpec } from "./plans-config.ts";
import { readPlanFiles } from "./plan-files.ts";
import { planOne } from "./plan-one.ts";
import { compareScores, scorePlan, type PlanScore } from "./plan-score.ts";

/** One run of a plan at a limit. */
interface Row {
  id: string;
  run: number;
  limit: number;
  /** Absent when the run gave no plan (`error` says why). */
  score?: PlanScore;
  error?: string;
  /** Wall-clock seconds of the whole run. */
  seconds: number;
  /** Its exact solves, and how many of them ran into the limit. */
  solves: number;
  atLimit: number;
}

const specs = expandPlans(parsePlansConfig(plansConfig));
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
/** A plan's runs, as predefined.ts has them. */
const layoutsOf = (spec: PlanSpec): (number[] | undefined)[] =>
  spec.flow === "progression" && spec.route ? cutLayouts(spec.route) : [undefined];

async function worker(limit: number, id: string, run: number) {
  const spec = specs.find((s) => s.id === id)!;
  const cuts = layoutsOf(spec)[run];
  const t0 = Date.now();
  let row: Row;
  try {
    // The limit under test, not the spec's own; a run that is one solve starts from the
    // committed plan's solver values, as in a generation.
    const { guide, result } = await planOne(
      { ...spec, timeLimitSec: limit },
      limit,
      cuts?.length ? undefined : readPlanFiles().find((p) => p.spec === id)?.solution,
      cuts,
    );
    const solves = result.solves ?? [];
    row = {
      id,
      run,
      limit,
      score: scorePlan(guide, spec),
      seconds: (Date.now() - t0) / 1000,
      solves: solves.length,
      atLimit: solves.filter((s) => s.status === "timedout").length,
    };
  } catch (err) {
    row = {
      id,
      run,
      limit,
      error: String(err),
      seconds: (Date.now() - t0) / 1000,
      solves: 0,
      atLimit: 0,
    };
  }
  console.log(`RESULT ${JSON.stringify(row)}`);
}

function runWorker(limit: number, id: string, run: number): Promise<Row> {
  return new Promise((resolve) => {
    const failed = (why: string): Row => ({
      id,
      run,
      limit,
      error: why,
      seconds: 0,
      solves: 0,
      atLimit: 0,
    });
    const child = spawn(
      "pnpm",
      [
        "exec",
        "vite-node",
        "--config",
        "vitest.config.ts",
        "scripts/planner/bench-time-limits.ts",
        "--worker",
        String(limit),
        id,
        String(run),
      ],
      { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] },
    );
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("error", (err) => resolve(failed(`could not start (${String(err)})`)));
    child.on("exit", (code, signal) => {
      const line = out.split("\n").find((l) => l.startsWith("RESULT "));
      resolve(
        line
          ? (JSON.parse(line.slice(7)) as Row)
          : failed(`its process stopped with ${signal ?? `exit code ${code}`}`),
      );
    });
  });
}

const valid = (r: Row): r is Row & { score: PlanScore } => !!r.score && !r.score.problems.length;
/** What a plan is compared by: the story cost, or its ABS outside the story. */
const costOf = (s: PlanScore) => s.cost ?? s.abs;

function report(rows: Row[], limits: number[], plans: PlanSpec[]) {
  const num = (n: number) => Math.round(n).toLocaleString("en");
  const cell = (s: string) => s.padStart(40);
  console.log(`\n${"plan".padEnd(28)}${limits.map((l) => cell(`${l} s`)).join("")}`);
  console.log(
    `${"".padEnd(28)}${limits.map(() => cell("best · worst over · time · at limit")).join("")}`,
  );
  const totals = limits.map(() => ({ cost: 0, seconds: 0, atLimit: 0, solves: 0, plans: 0 }));
  for (const spec of plans) {
    const cells = limits.map((limit, i) => {
      const mine = rows.filter((r) => r.id === spec.id && r.limit === limit);
      if (mine.length < layoutsOf(spec).length) return cell(mine.length ? "not complete" : "–");
      const ok = mine.filter(valid).sort((a, b) => compareScores(a.score, b.score));
      const seconds = mine.reduce((n, r) => n + r.seconds, 0);
      const atLimit = mine.reduce((n, r) => n + r.atLimit, 0);
      const solves = mine.reduce((n, r) => n + r.solves, 0);
      if (!ok.length) return cell(`no valid plan · ${num(seconds)} s`);
      const best = costOf(ok[0].score);
      const worst = Math.max(...ok.map((r) => costOf(r.score)));
      const t = totals[i];
      t.cost += best;
      t.seconds += seconds;
      t.atLimit += atLimit;
      t.solves += solves;
      t.plans++;
      return cell(
        `${num(best)} · +${((100 * (worst - best)) / best).toFixed(1)}% · ${num(seconds)} s · ${atLimit}/${solves}` +
          (ok.length < mine.length ? ` · ${mine.length - ok.length} failed` : ""),
      );
    });
    if (cells.some((c) => c.trim() !== "–")) console.log(spec.id.padEnd(28) + cells.join(""));
  }
  console.log(
    `${"all (plans counted)".padEnd(28)}${totals
      .map((t) =>
        cell(`${num(t.cost)} · ${num(t.seconds)} s · ${t.atLimit}/${t.solves} (${t.plans})`),
      )
      .join("")}`,
  );
}

async function main() {
  const limits = (arg("--limits") ?? "300,150").split(",").map(Number);
  const jobs = Math.max(1, Number(arg("--jobs") ?? 4) || 1);
  const only = arg("--plans")?.split(",");
  const variant = arg("--variant");
  const unknown = (only ?? []).filter((k) => !specs.some((s) => s.id === k));
  if (unknown.length) throw new Error(`unknown plan(s): ${unknown.join(", ")}`);
  const plans = specs.filter(
    (s) => (!only || only.includes(s.id)) && (!variant || s.id.endsWith(`/${variant}`)),
  );
  const out = arg("--out");
  const rows: Row[] =
    out && existsSync(out)
      ? readFileSync(out, "utf8")
          .split("\n")
          .filter(Boolean)
          .map((l) => JSON.parse(l) as Row)
      : [];
  // A plan's runs at every limit side by side, so the limits are measured under the same load.
  const tasks = plans
    .flatMap((s) =>
      layoutsOf(s).flatMap((_, run) => limits.map((limit) => ({ id: s.id, run, limit }))),
    )
    .filter((t) => !rows.some((r) => r.id === t.id && r.run === t.run && r.limit === t.limit));
  if (tasks.length)
    console.log(`time limits: ${tasks.length} runs of ${plans.length} plans, ${jobs} at once`);
  const t0 = Date.now();
  let next = 0;
  const take = async () => {
    while (next < tasks.length) {
      const t = tasks[next++];
      const row = await runWorker(t.limit, t.id, t.run);
      rows.push(row);
      if (out) appendFileSync(out, `${JSON.stringify(row)}\n`);
      console.log(
        `  ${t.id} run ${t.run + 1} at ${t.limit} s: ` +
          (row.score
            ? `${row.score.problems.length ? "INVALID" : "valid"} · ${row.score.cost === undefined ? `${row.score.abs} ABS` : `cost ${Math.round(row.score.cost)}`} · ${row.seconds.toFixed(0)} s · ${row.atLimit}/${row.solves} at the limit`
            : `failed (${row.error})`),
      );
    }
  };
  await Promise.all(Array.from({ length: jobs }, take));
  if (tasks.length) console.log(`time limits: done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  report(rows, limits, plans);
}

const w = process.argv.indexOf("--worker");
if (w >= 0)
  await worker(Number(process.argv[w + 1]), process.argv[w + 2], Number(process.argv[w + 3]));
else await main();
