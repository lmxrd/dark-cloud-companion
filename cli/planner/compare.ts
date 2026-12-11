// Compares plan files with the ones they would replace, by what they are like to follow
// (plan-measure.ts), for reviewing a plan run before anything is committed (`cli plans compare`).
// Numbers a new plan should not be judged without: a plan can cost less while being weaker to play
// in the middle of the game.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { PLANS_DIR, ROOT } from "../../integrations/plans.ts";
import { planKey, type PlanFile } from "../../scripts/planner/plan-files.ts";
import {
  measurePlan,
  STRENGTH_CHAPTERS,
  type PlanMeasure,
} from "../../scripts/planner/plan-measure.ts";
import { plansConfig } from "../../scripts/planner/plans.config.ts";
import { expandPlans, parsePlansConfig } from "../../scripts/planner/plans-config.ts";
import { num } from "@/lib/site/format";

export interface CompareOptions {
  /** Only these plans (`<target>/<variant>`); all changed plans when empty. */
  keys: readonly string[];
  /** The commit or branch to compare the working tree's plans with (default HEAD). */
  against?: string;
  /** A folder of plan files to compare with the working tree's, instead of a commit. */
  from?: string;
  /** The unchanged plans too. */
  all?: boolean;
}

/** Writes the comparison, a line at a time, to `out`. */
export function comparePlans(opts: CompareOptions, out: (line: string) => void): void {
  const { keys, from, all } = opts;
  const against = opts.against ?? "HEAD";
  const specs = expandPlans(parsePlansConfig(plansConfig));

  const readDir = (dir: string) =>
    new Map(
      readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => [f, JSON.parse(readFileSync(join(dir, f), "utf8")) as PlanFile]),
    );
  /** The plan file as it is in a commit; undefined when the commit has none of that name. */
  function committed(file: string): PlanFile | undefined {
    try {
      const path = relative(ROOT, join(PLANS_DIR, file));
      const text = execFileSync("git", ["show", `${against}:${path}`], {
        cwd: ROOT,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 64 * 1024 * 1024,
      });
      return JSON.parse(text) as PlanFile;
    } catch {
      return undefined;
    }
  }

  // The plans to judge (the newer side) and what each would replace (the older side).
  const newer = readDir(from ?? PLANS_DIR);
  const older = (file: string) => {
    if (!from) return committed(file);
    const path = join(PLANS_DIR, file);
    return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as PlanFile) : undefined;
  };
  const labels = from ? ["in the tree", "in the folder"] : [`at ${against}`, "in the tree"];

  const change = (a: number, b: number) => {
    if (!a) return b ? "new" : "";
    const p = Math.round(((b - a) / a) * 100);
    return `${p > 0 ? "+" : ""}${p}%`;
  };
  const pad = (s: string, n: number) => s.padStart(n);
  /** The change of a share, in percentage points. */
  const points = (a: number | undefined, b: number | undefined) => {
    if (a === undefined || b === undefined) return "";
    const p = Math.round((b - a) * 100);
    return p ? `${p > 0 ? "+" : ""}${p}pt` : "0";
  };
  const row = (label: string, m: PlanMeasure) =>
    `  ${label.padEnd(14)}${pad(num(m.abs), 9)}${pad(num(m.gilda), 9)}${pad(m.effort.toFixed(1), 8)}${pad(num(m.grind), 8)}${pad(num(m.farm), 8)}   ${m.beyond.map((b) => pad(b === undefined ? "-" : `${Math.round(b * 100)}%`, 7)).join("")}`;

  const totals = { a: [] as PlanMeasure[], b: [] as PlanMeasure[] };
  let shown = 0;
  for (const [file, plan] of [...newer].sort((x, y) =>
    (planKey(x[1]) ?? "").localeCompare(planKey(y[1]) ?? ""),
  )) {
    const key = planKey(plan);
    if (!key || (keys.length && !keys.includes(key))) continue;
    const old = older(file);
    const same = !!old && JSON.stringify(old.guide.steps) === JSON.stringify(plan.guide.steps);
    if (same && !all && !keys.length) continue;
    const wanted = specs.find((s) => s.id === key)?.abilities ?? [];
    const b = measurePlan(plan.guide, wanted);
    const a = old ? measurePlan(old.guide, wanted) : undefined;
    if (shown++ === 0)
      out(
        `${" ".repeat(16)}${pad("ABS", 9)}${pad("gilda", 9)}${pad("effort", 8)}${pad("grind", 8)}${pad("farm", 8)}   next chapter's first floor beyond three combos, weapon at the end of chapter ${STRENGTH_CHAPTERS.join(", ")} (less is stronger)`,
      );
    out(
      `\n${key}${same ? " (the same steps)" : ""}${b.errors ? ` — ${b.errors} simulator errors` : ""}`,
    );
    if (a) out(row(labels[0], a));
    out(row(labels[1], b));
    if (a && !same) {
      out(
        `  ${"change".padEnd(14)}${pad(change(a.abs, b.abs), 9)}${pad(change(a.gilda, b.gilda), 9)}${pad(change(a.effort, b.effort), 8)}${" ".repeat(16)}   ${a.beyond.map((s, i) => pad(points(s, b.beyond[i]), 7)).join("")}`,
      );
      const moved = wanted.filter((w) => a.abilities[w] !== b.abilities[w]);
      if (moved.length)
        out(
          `  abilities     ${moved.map((w) => `${w} from chapter ${a.abilities[w]} → ${b.abilities[w]}`).join(", ")}`,
        );
      const coins = (m: PlanMeasure) =>
        m.coins.map((c) => `${c.name} ch. ${c.chapter}`).join(", ") || "none";
      if (coins(a) !== coins(b)) out(`  coins         ${coins(a)} → ${coins(b)}`);
      if (a.loose !== b.loose)
        out(`  loose items before the final weapon: ${a.loose} → ${b.loose}`);
      if (a.finish !== b.finish) out(`  finishes in chapter ${a.finish} → ${b.finish}`);
      totals.a.push(a);
      totals.b.push(b);
    }
  }
  if (!shown) out(`No plan differs from the one ${labels[0]}.`);
  else if (totals.a.length > 1) {
    const sum = (ms: PlanMeasure[]): PlanMeasure => ({
      ...ms[0],
      abs: ms.reduce((n, m) => n + m.abs, 0),
      gilda: ms.reduce((n, m) => n + m.gilda, 0),
      effort: ms.reduce((n, m) => n + m.effort, 0),
      grind: ms.reduce((n, m) => n + m.grind, 0),
      farm: ms.reduce((n, m) => n + m.farm, 0),
      beyond: ms[0].beyond.map(
        (_, i) => ms.reduce((n, m) => n + (m.beyond[i] ?? 1), 0) / ms.length,
      ),
    });
    const [a, b] = [sum(totals.a), sum(totals.b)];
    out(`\nThe ${totals.a.length} changed plans together`);
    out(row(labels[0], a));
    out(row(labels[1], b));
    out(
      `  ${"change".padEnd(14)}${pad(change(a.abs, b.abs), 9)}${pad(change(a.gilda, b.gilda), 9)}${pad(change(a.effort, b.effort), 8)}${" ".repeat(16)}   ${a.beyond.map((s, i) => pad(points(s, b.beyond[i]), 7)).join("")}`,
    );
  }
}
