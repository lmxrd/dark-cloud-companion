import loadHighs from "highs";
import { logger } from "@/lib/site/log";

const log = logger("planner", "highs");

type Highs = Awaited<ReturnType<typeof loadHighs>>;
let instance: Promise<Highs> | undefined;

/** Lazily loads the HiGHS WebAssembly solver (once). In the browser the wasm file is fetched from the app bundle. */
function getHighs(): Promise<Highs> {
  instance ??= (async () => {
    const isNode = typeof process !== "undefined" && !!process.versions?.node;
    if (isNode) return loadHighs();
    const wasm = (await import("highs/runtime?url")).default;
    return loadHighs({ locateFile: () => wasm });
  })();
  return instance;
}

export interface LpRow {
  name: string;
  coeffs: Map<string, number>;
  min?: number;
  max?: number;
}

export interface LpModel {
  /** Variable name -> objective coefficient. */
  objective: Map<string, number>;
  rows: LpRow[];
  integers: string[];
  /** Upper bounds for variables (lower bound is always 0). */
  upper?: Map<string, number>;
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(6));
const term = (c: number, v: string) => `${c < 0 ? "-" : "+"} ${num(Math.abs(c))} ${v}`;

/** Serialises to CPLEX LP format (variable/row names must start with a letter other than e/E followed by digits). */
export function toLp(m: LpModel): string {
  const out: string[] = ["Minimize"];
  const obj = [...m.objective].filter(([, c]) => c !== 0);
  out.push(` obj: ${obj.length ? obj.map(([v, c]) => term(c, v)).join(" ") : "0 vz"}`);
  out.push("Subject To");
  for (const r of m.rows) {
    const expr = [...r.coeffs]
      .filter(([, c]) => c !== 0)
      .map(([v, c]) => term(c, v))
      .join(" ");
    if (!expr) continue;
    if (r.min !== undefined) out.push(` ${r.name}_lo: ${expr} >= ${num(r.min)}`);
    if (r.max !== undefined) out.push(` ${r.name}_hi: ${expr} <= ${num(r.max)}`);
  }
  if (m.upper?.size) {
    out.push("Bounds");
    for (const [v, u] of m.upper) out.push(` 0 <= ${v} <= ${num(u)}`);
  }
  if (m.integers.length) {
    out.push("Generals");
    out.push(` ${m.integers.join(" ")}`);
  }
  out.push("End");
  return out.join("\n");
}

export interface LpSolution {
  status: "optimal" | "infeasible" | "timedout" | "error";
  value?: number;
  values: Map<string, number>;
}

/** Solves a model with HiGHS. */
export async function solveLp(
  m: LpModel,
  opts: {
    timeLimitSec?: number;
    mipGap?: number;
    /**
     * A limit on the work of a solve, the same on any machine (unlike `timeLimitSec`): branch-and-
     * bound nodes and simplex iterations. With `seed`, the same model gives the same answer.
     */
    maxNodes?: number;
    maxIterations?: number;
    /** HiGHS's random seed (it breaks some ties with it). */
    seed?: number;
  } = {},
): Promise<LpSolution> {
  const highs = await getHighs();
  const t0 = Date.now();
  return highs.withModel({ format: "lp", data: toLp(m) }, (model): LpSolution => {
    model.options.set({
      output_flag: false,
      time_limit: opts.timeLimitSec ?? 10,
      mip_rel_gap: opts.mipGap ?? 0.001,
      ...(opts.maxNodes !== undefined ? { mip_max_nodes: opts.maxNodes } : {}),
      ...(opts.maxIterations !== undefined ? { simplex_iteration_limit: opts.maxIterations } : {}),
      ...(opts.seed !== undefined ? { random_seed: opts.seed } : {}),
    });
    const { numCols } = model.getDimensions();
    const names = Array.from({ length: numCols }, (_, i) => model.getColName(i));
    const run = model.run();
    const S = highs.constants.modelStatus;
    const info = (name: string) => {
      try {
        return Number(model.info.get(name));
      } catch {
        return undefined;
      }
    };
    const seconds = (Date.now() - t0) / 1000;
    const gap = m.integers.length ? info("mip_gap") : undefined;
    // 2 = a feasible primal solution is available.
    const feasible = info("primal_solution_status") === 2;
    const values = new Map<string, number>();
    if (feasible) {
      const x = model.getSolution().colValue;
      names.forEach((n, i) => values.set(n, x[i]));
    }
    const value = feasible ? model.getObjectiveValue() : undefined;
    const status = run.modelStatus;
    const done = (r: LpSolution): LpSolution => {
      log.debug(
        "{status} in {seconds} s: {rows} rows, {cols} columns, objective {value}, gap {gap}",
        {
          status: r.status,
          seconds,
          rows: m.rows.length,
          cols: numCols,
          value,
          gap,
        },
      );
      return r;
    };
    if (status === S.optimal) return done({ status: "optimal", value, values });
    if (
      status === S.infeasible ||
      status === S.unboundedOrInfeasible ||
      status === S.objectiveBound
    )
      return done({ status: "infeasible", values: new Map() });
    if (status === S.timeLimit || status === S.interrupted)
      return done(
        feasible ? { status: "timedout", value, values } : { status: "timedout", values },
      );
    log.warn("HiGHS ended with model status {status}", { status });
    return done({ status: "error", values });
  });
}
