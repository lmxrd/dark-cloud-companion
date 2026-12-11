// Rollouts (design: .local/planner/lookahead.md, "C2"): the step solve's setup chosen chapter by
// chapter by finishing the plan each way. The plan is built whole with each of the sixteen setups
// and the best kept; then, a chapter at a time from the second on, each setup is tried from that
// chapter on (the chapters before keeping theirs) and a better plan kept. The plan kept so far is
// always among the ways tried, so the result is never worse than the best single setup. Slow (about
// a hundred builds a plan): for the built-in plans the CLI makes, not the planner page.
import type { SolveSetup } from "./variants";
import { buildPlan, type BuildOptions, type BuildResult } from "./build";
import type { Needs } from "./needs";
import { ABS_PER_FLOOR } from "./story";
import { logger } from "@/lib/log";

const log = logger("planner", "rollout");

/** Every setup of the step solve, in a fixed order. */
export const SETUPS: SolveSetup[] = Array.from({ length: 16 }, (_, n) => ({
  abilitiesFirst: !!(n & 8),
  solveAbilities: !!(n & 4),
  lastSpFree: !!(n & 2),
  oneSphereLast: !!(n & 1),
}));

type Built = BuildResult & { needs: Needs };

/** Total ABS of a plan. */
const absOf = (r: BuildResult) => Math.round(r.spent.reduce((n, x) => n + x.abs, 0));

/**
 * The better of two plans for a rollout: finished, valid, the least grinding, the least ABS, the
 * least effort (each chapter's ABS in floors' worth of it), the least gilda.
 */
export function rolloutBetter(a: BuildResult, b: BuildResult): boolean {
  const key = (r: BuildResult) => [
    r.finished === undefined ? 1 : 0,
    r.errors.length ? 1 : 0,
    Math.round(r.grind.abs),
    absOf(r),
    Math.round(r.spent.reduce((n, x, c) => n + x.abs / (ABS_PER_FLOOR[c] || 1), 0) * 100),
    Math.round(r.spent.reduce((n, x) => n + x.gilda, 0)),
  ];
  const [x, y] = [key(a), key(b)];
  const i = x.findIndex((v, n) => v !== y[n]);
  return i >= 0 && x[i] < y[i];
}

/** Builds a plan for one route by rollouts (see the module's comment). */
export async function rolloutPlan(opts: BuildOptions): Promise<Built> {
  const build = (setups: (SolveSetup | undefined)[]) => buildPlan({ ...opts, setups });
  const from = (s: SolveSetup) => Array.from({ length: 9 }, () => s);

  let best: Built | undefined;
  let chosen: SolveSetup[] = [];
  for (const s of SETUPS) {
    const made = await build(from(s));
    if (!best || rolloutBetter(made, best)) [best, chosen] = [made, from(s)];
  }
  // The chapters the plan works in, the first one's setup settled by the round above.
  const chapters = best!.ends.map((e) => e.chapter).slice(1);
  for (const c of chapters) {
    const kept = chosen[c];
    for (const s of SETUPS) {
      if (s === kept) continue;
      const setups = chosen.map((x, d) => (d < c ? x : s));
      const made = await build(setups);
      if (rolloutBetter(made, best!)) [best, chosen] = [made, setups];
    }
    log.info("chapter {c}: {abs} ABS", { c, abs: absOf(best!) });
  }
  return best!;
}

/** The builds a rollout makes for a plan working in `chapters` chapters. */
export const rolloutRuns = (chapters: number) =>
  SETUPS.length + (SETUPS.length - 1) * (chapters - 1);
