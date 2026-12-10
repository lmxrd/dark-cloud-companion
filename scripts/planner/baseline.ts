// Sets every plan beside the baseline for its weapon: JungleJim's recipe written down as a plan
// (data/manual/plans/). Measured the way `pnpm plans:compare`
// measures plans (plan-measure.ts); ABS, gilda and earning effort also as a share of the baseline's.
//   pnpm plans:baseline              every weapon with a JungleJim plan
//   pnpm plans:baseline <target>…    only these weapons (e.g. island-king)
import { num } from "../../src/lib/format.ts";
import { getWeapon } from "../../src/lib/planner/sources.ts";
import type { AbilityId } from "../../src/lib/schemas.ts";
import { readAllPlanFiles, type PlanFile } from "./plan-files.ts";
import { measurePlan, STRENGTH_CHAPTERS, type PlanMeasure } from "./plan-measure.ts";
import { plansConfig } from "./plans.config.ts";
import { expandPlans, parsePlansConfig } from "./plans-config.ts";
import { setupScriptLogging } from "../log.ts";

await setupScriptLogging();

const BASELINE = "junglejim";
const targets = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const specs = expandPlans(parsePlansConfig(plansConfig));
const files = readAllPlanFiles();
const targetOf = (f: PlanFile) => f.guide.id.replace(/-(cli-.*-)?[0-9a-f]{6}$/, "");
const labelOf = (f: PlanFile) =>
  f.variant ?? f.guide.id.match(/-cli-(.*)-[0-9a-f]{6}$/)?.[1] ?? f.guide.id;

/** A number and its share of the baseline's ("42,016 (+12%)"). */
const vs = (n: number, base: number, digits = 0) =>
  `${digits ? n.toFixed(digits) : num(n)}${base ? ` (${n >= base ? "+" : ""}${Math.round((100 * (n - base)) / base)}%)` : ""}`;

const row = (label: string, m: PlanMeasure, b: PlanMeasure, wanted: readonly AbilityId[]) => [
  label,
  m.errors ? `${m.errors} errors` : "valid",
  vs(m.abs, b.abs),
  vs(m.gilda, b.gilda),
  vs(m.effort, b.effort, 1),
  num(m.grind),
  `ch. ${m.finish}`,
  m.strength.map(num).join(" / "),
  wanted.map((a) => m.abilities[a] ?? 9).join(" "),
];

const header = [
  "plan",
  "valid",
  "ABS",
  "gilda",
  "effort",
  "grind",
  "done",
  `strength (ch. ${STRENGTH_CHAPTERS.join(", ")})`,
  "abilities (ch.)",
];

for (const base of files.filter((f) => f.variant === BASELINE)) {
  const target = targetOf(base);
  if (targets.length && !targets.includes(target)) continue;
  const wanted = specs.find((s) => s.targetId === target)?.abilities ?? [];
  const b = measurePlan(base.guide, wanted);
  const rows = [
    row("JungleJim", b, b, wanted),
    ...files
      .filter((f) => f !== base && targetOf(f) === target)
      .map((f) => row(labelOf(f), measurePlan(f.guide, wanted), b, wanted)),
  ];
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r: string[]) => r.map((c, i) => c.padEnd(widths[i])).join("  ");
  console.log(
    `\n${getWeapon(target).name}${wanted.length ? ` (abilities: ${wanted.join(", ")})` : ""}`,
  );
  console.log(line(header));
  for (const r of rows) console.log(line(r));
}
