// Compares plan files with the ones they would replace, by what they are like to follow
// (plan-measure.ts), for reviewing a plan run before anything is committed.
//   pnpm plans:compare                     the plan files in the working tree against the last commit
//   pnpm plans:compare <key>…              only these plans (<target>/<variant>)
//   pnpm plans:compare --all               the unchanged plans too
//   pnpm plans:compare --against <ref>     against another commit or branch
//   pnpm plans:compare --from <folder>     plan files kept in a folder, against the working tree's
// Numbers a re-solved plan should not be judged without: the story cost that picked it is the
// solver's own, and a plan can win it by a hair while being weaker in the middle of the game.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { PLANS_DIR, ROOT } from "../../integrations/plans.ts";
import { planKey, type PlanFile } from "./plan-files.ts";
import { measurePlan, STRENGTH_CHAPTERS, type PlanMeasure } from "./plan-measure.ts";
import { plansConfig } from "./plans.config.ts";
import { expandPlans, parsePlansConfig } from "./plans-config.ts";
import { num } from "../../src/lib/format.ts";

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const against = option("--against") ?? "HEAD";
const from = option("--from");
const all = args.includes("--all");
const keys = args.filter(
  (a, i) => !a.startsWith("--") && args[i - 1] !== "--against" && args[i - 1] !== "--from",
);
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
const row = (label: string, m: PlanMeasure) =>
  `  ${label.padEnd(14)}${pad(num(m.abs), 9)}${pad(num(m.gilda), 9)}${pad(m.effort.toFixed(1), 8)}${pad(num(m.grind), 8)}${pad(num(m.farm), 8)}   ${m.strength.map((s) => pad(num(s), 7)).join("")}`;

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
    console.log(
      `${" ".repeat(16)}${pad("ABS", 9)}${pad("gilda", 9)}${pad("effort", 8)}${pad("grind", 8)}${pad("farm", 8)}   strength at the end of chapter ${STRENGTH_CHAPTERS.join(", ")}`,
    );
  console.log(
    `\n${key}${same ? " (the same steps)" : ""}${b.errors ? ` — ${b.errors} simulator errors` : ""}`,
  );
  if (a) console.log(row(labels[0], a));
  console.log(row(labels[1], b));
  if (a && !same) {
    console.log(
      `  ${"change".padEnd(14)}${pad(change(a.abs, b.abs), 9)}${pad(change(a.gilda, b.gilda), 9)}${pad(change(a.effort, b.effort), 8)}${" ".repeat(16)}   ${a.strength.map((s, i) => pad(change(s, b.strength[i]), 7)).join("")}`,
    );
    const moved = wanted.filter((w) => a.abilities[w] !== b.abilities[w]);
    if (moved.length)
      console.log(
        `  abilities     ${moved.map((w) => `${w} from chapter ${a.abilities[w]} → ${b.abilities[w]}`).join(", ")}`,
      );
    const coins = (m: PlanMeasure) =>
      m.coins.map((c) => `${c.name} ch. ${c.chapter}`).join(", ") || "none";
    if (coins(a) !== coins(b)) console.log(`  coins         ${coins(a)} → ${coins(b)}`);
    if (a.loose !== b.loose)
      console.log(`  loose items before the final weapon: ${a.loose} → ${b.loose}`);
    if (a.finish !== b.finish) console.log(`  finishes in chapter ${a.finish} → ${b.finish}`);
    totals.a.push(a);
    totals.b.push(b);
  }
}
if (!shown) console.log(`No plan differs from the one ${labels[0]}.`);
else if (totals.a.length > 1) {
  const sum = (ms: PlanMeasure[]): PlanMeasure => ({
    ...ms[0],
    abs: ms.reduce((n, m) => n + m.abs, 0),
    gilda: ms.reduce((n, m) => n + m.gilda, 0),
    effort: ms.reduce((n, m) => n + m.effort, 0),
    grind: ms.reduce((n, m) => n + m.grind, 0),
    farm: ms.reduce((n, m) => n + m.farm, 0),
    strength: ms[0].strength.map((_, i) => ms.reduce((n, m) => n + m.strength[i], 0)),
  });
  const [a, b] = [sum(totals.a), sum(totals.b)];
  console.log(`\nThe ${totals.a.length} changed plans together`);
  console.log(row(labels[0], a));
  console.log(row(labels[1], b));
  console.log(
    `  ${"change".padEnd(14)}${pad(change(a.abs, b.abs), 9)}${pad(change(a.gilda, b.gilda), 9)}${pad(change(a.effort, b.effort), 8)}${" ".repeat(16)}   ${a.strength.map((s, i) => pad(change(s, b.strength[i]), 7)).join("")}`,
  );
}
