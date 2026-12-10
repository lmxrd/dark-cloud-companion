import { createHash } from "node:crypto";
// `cli plans`: the CLI's own planner, working backwards from the finished weapon (cli/planner/).
// Balanced plans on the route of plans.config.ts. It reports what the route needs (the backward
// pass) and a plan built greedily under each rule for spreading the work over the chapters.
// `pnpm plans` keeps the solver.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCommand, UsageError } from "@stdx/cli";
import { names } from "@/lib/gamedata";
import { getWeapon } from "@/lib/planner/sources";
import { abilityId, STAT_KEYS, type AbilityId, type StatKey, type Stats } from "@/lib/schemas";
import { expandPlans, parsePlansConfig } from "../../scripts/planner/plans-config.ts";
import { plansConfig } from "../../scripts/planner/plans.config.ts";
import { routeNeeds, statTotal } from "../planner/needs.ts";
import { sphereDates } from "../planner/dates.ts";
import {
  planName,
  SPHERE_MODES,
  type SphereMode,
  buildPlan,
  LEVELLING_TRIED,
  LEVELLINGS,
  type Levelling,
  DEFAULT_RULES,
  RULES,
  type BuildResult,
  type Rule,
  type Start,
} from "../planner/build.ts";
import {
  buildReport,
  measuredReport,
  needsReport,
  rulesReport,
  type MeasuredPlan,
} from "../planner/report.ts";
import { resultToGuide } from "../planner/guide.ts";
import { measurePlan } from "../../scripts/planner/plan-measure.ts";
import { PLANS_DIR } from "../../integrations/plans.ts";
import {
  planKey,
  planPath,
  readAllPlanFiles,
  type PlanFile,
} from "../../scripts/planner/plan-files.ts";

interface StartFlags {
  "from-chapter"?: string;
  "from-weapon"?: string;
  "from-level"?: string;
  "from-sp"?: string;
  "from-stats"?: string;
  "from-abilities"?: string;
}

const count = (flag: string, value: string) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new UsageError(`--${flag} must be a whole number`);
  return n;
};

/**
 * The `--from-*` flags as a start, checked: a chapter to finish by, a weapon of the route, and the
 * weapon as held (level, SP, stats as `at=40,fl=12`, abilities as `poison,steal`).
 */
function parseStart(route: string[], f: StartFlags, finishBy: number): Start | undefined {
  if (f["from-chapter"] === undefined) {
    const other = Object.keys(f).find((k) => k.startsWith("from-") && f[k as keyof StartFlags]);
    if (other) throw new UsageError(`--${other} needs --from-chapter`);
    return undefined;
  }
  const c = Number(f["from-chapter"]);
  // Chapter 8: a Balanced build with everything on sale then, finished in chapter 8.
  if (!Number.isInteger(c) || c < 2 || c > Math.max(finishBy, 8))
    throw new UsageError(`--from-chapter must be a chapter from 2 to ${Math.max(finishBy, 8)}`);
  const id = f["from-weapon"] ?? route[0];
  if (!route.includes(id))
    throw new UsageError(`--from-weapon must be a weapon of the route: ${route.join(", ")}`);
  const start: Start = { chapter: c, weaponId: id };
  if (f["from-level"] !== undefined) start.level = count("from-level", f["from-level"]);
  if (f["from-sp"] !== undefined) start.sp = count("from-sp", f["from-sp"]);
  if (f["from-stats"] !== undefined) {
    const stats: Partial<Stats> = {};
    for (const pair of f["from-stats"].split(",").filter(Boolean)) {
      const [k, v] = pair.split("=");
      if (!STAT_KEYS.includes(k as StatKey) || v === undefined)
        throw new UsageError(`--from-stats takes stat=value pairs of ${STAT_KEYS.join(", ")}`);
      stats[k as StatKey] = count("from-stats", v);
    }
    const max = getWeapon(id).maxStats;
    const over = STAT_KEYS.find((k) => (stats[k] ?? 0) > max[k]);
    if (over) throw new UsageError(`--from-stats: ${over} is over ${id}'s maximum ${max[over]}`);
    start.stats = stats;
  }
  if (f["from-abilities"] !== undefined) {
    const ids = f["from-abilities"].split(",").filter(Boolean);
    const bad = ids.find((a) => !abilityId.safeParse(a).success);
    if (bad)
      throw new UsageError(
        `--from-abilities: '${bad}' is not one of ${abilityId.options.join(", ")}`,
      );
    start.abilities = ids as AbilityId[];
  }
  return start;
}

/** The Balanced plans that follow a fixed route, by final weapon. */
const balanced = () =>
  expandPlans(parsePlansConfig(plansConfig)).filter((s) => s.route && s.id.endsWith("/balanced"));

export const plans = defineCommand({
  name: "plans",
  description: "Plan a Balanced build of a final weapon: what its route needs, and a plan per rule",
  examples: ["cli plans island-king", "cli plans island-king --out /tmp/plans"],
  args: [
    { name: "weapon", required: true, description: "The final weapon, by id (e.g. island-king)" },
  ],
  flags: {
    out: { type: "string", default: ".local/planner", description: "Where the reports go" },
    write: {
      type: "string",
      description:
        "Put this plan (e.g. solve-C) in the tree in place of the target's Balanced plan (only from the beginning)",
    },
    "plans-dir": {
      type: "string",
      default: PLANS_DIR,
      description: "Where each plan is also written as a standalone plan (the app's plans folder)",
    },
    rule: {
      type: "string",
      description: `The rule for spreading the work (${Object.keys(RULES).join(", ")}; default: ${DEFAULT_RULES.join(", ")})`,
    },
    uneven: {
      type: "boolean",
      description:
        "Let a chapter cost less than the one before (by default none does; chapter 6 a little less than 5)",
    },
    levelling: {
      type: "string",
      description: `One way of levelling the weapons on the way (${LEVELLINGS.join(", ")}; default: the best of ${LEVELLING_TRIED.join(", ")})`,
    },
    spheres: {
      type: "string",
      description: `How side weapons are chosen (${Object.keys(SPHERE_MODES).join(", ")}; default: optimized)`,
    },
    "from-chapter": {
      type: "string",
      description:
        "Start the plan in this chapter (2–8; 8: finished in chapter 8) instead of at the beginning",
    },
    "from-weapon": {
      type: "string",
      description: "With --from-chapter: the route weapon held then (default: the route's first)",
    },
    "from-level": { type: "string", description: "With --from-chapter: the weapon's level (+0)" },
    "from-sp": {
      type: "string",
      description: "With --from-chapter: SP held (default: base SP and what the levels gave)",
    },
    "from-stats": {
      type: "string",
      description: "With --from-chapter: stats other than the base, e.g. at=40,fl=12",
    },
    "from-abilities": {
      type: "string",
      description: "With --from-chapter: every ability held, e.g. poison,steal (default: its own)",
    },
  },
  async run({ args, flags, stdout }) {
    const spec = balanced().find((s) => s.targetId === args.weapon);
    if (!spec)
      throw new UsageError(
        `No Balanced plan with a route for '${args.weapon}'; the weapons are ${balanced()
          .map((s) => s.targetId)
          .join(", ")}`,
      );
    const needs = routeNeeds(spec.route!, spec.abilities);
    const title = `${names.weapons[spec.targetId] ?? spec.targetId} (Balanced)`;
    mkdirSync(flags.out, { recursive: true });
    const file = join(flags.out, `${spec.targetId}-needs.md`);
    writeFileSync(file, needsReport(title, needs, await sphereDates(spec.spBonus)));
    for (const w of needs.weapons)
      stdout(
        `${(names.weapons[w.weaponId] ?? w.weaponId).padEnd(16)} from ch. ${w.from}   at least ${statTotal(w.least)} stat points, room for ${statTotal(w.room)} more`,
      );
    stdout(`\n${needs.leastTotal} stat points at least. Report: ${file}\n`);

    if (flags.rule !== undefined && !(flags.rule in RULES))
      throw new UsageError(`--rule must be one of ${Object.keys(RULES).join(", ")}`);
    if (flags.levelling !== undefined && !LEVELLINGS.includes(flags.levelling as Levelling))
      throw new UsageError(`--levelling must be one of ${LEVELLINGS.join(", ")}`);
    if (flags.spheres !== undefined && !(flags.spheres in SPHERE_MODES))
      throw new UsageError(`--spheres must be one of ${Object.keys(SPHERE_MODES).join(", ")}`);
    const finishBy = spec.progression.finishBy ?? 7;
    const start = parseStart(spec.route!, flags, finishBy);
    if (flags.write !== undefined && start)
      throw new UsageError("--write puts a plan from the beginning in the tree: no --from-*");
    const opts = {
      route: spec.route!,
      wanted: spec.abilities,
      spBonus: spec.spBonus,
      finishBy,
      ...(start ? { start } : {}),
      ...(flags.levelling ? { levelling: flags.levelling as Levelling } : {}),
      ...(flags.uneven ? { rising: false } : {}),
    };
    const suffix = start ? `-from-${start.chapter}-${start.weaponId}` : "";
    if (start)
      stdout(
        `From chapter ${start.chapter}, holding ${names.weapons[start.weaponId] ?? start.weaponId}:`,
      );
    const results: BuildResult[] = [];
    const modes = [(flags.spheres ?? "optimized") as SphereMode];
    for (const spheres of modes)
      for (const rule of flags.rule ? [flags.rule as Rule] : DEFAULT_RULES) {
        const built = await buildPlan({ ...opts, spheres }, rule);
        results.push(built);
        writeFileSync(
          join(flags.out, `${spec.targetId}-${planName(built, "-")}${suffix}.md`),
          buildReport(title, built),
        );
        const abs = built.spent.reduce((s, x) => s + x.abs, 0);
        stdout(
          `${planName(built).padEnd(15)} ${built.finished !== undefined ? `finished in ch. ${built.finished}` : "not finished"}, ${Math.round(abs)} ABS${built.grind.abs || built.grind.gilda ? ` (grinding ${Math.round(built.grind.abs)} ABS, ${Math.round(built.grind.gilda)} gilda in the last chapter)` : ""}, ${built.errors.length ? `${built.errors.length} simulator errors` : "valid"}`,
        );
      }
    // Each plan as a guide, measured beside the plan in the tree (from the beginning only: the plan
    // in the tree starts there).
    const planFiles = readAllPlanFiles();
    const inTree = planFiles.find((f) => planKey(f) === spec.id);
    // JungleJim's recipe for the target (data/manual/plans/), the baseline, when there is one.
    const baseline = planFiles.find(
      (f) => f.variant === "junglejim" && f.guide.id.startsWith(`${spec.targetId}-`),
    );
    const info = () => ({
      id: inTree?.guide.id ?? `${spec.targetId}-cli`,
      title: inTree?.guide.title ?? `${names.weapons[spec.targetId] ?? spec.targetId} — Balanced`,
      label: spec.label,
      spBonus: spec.spBonus,
    });
    const guides = results.map((r) => ({ r, guide: resultToGuide(r, info()) }));
    const measured: MeasuredPlan[] = [
      ...(baseline && !start
        ? [{ label: "JungleJim", measure: measurePlan(baseline.guide, spec.abilities) }]
        : []),
      ...(inTree && !start
        ? [{ label: "in the tree", measure: measurePlan(inTree.guide, spec.abilities) }]
        : []),
      ...guides.map(({ r, guide }) => ({
        label: planName(r),
        measure: measurePlan(guide, spec.abilities),
      })),
    ];
    const rulesFile = join(flags.out, `${spec.targetId}-compared${suffix}.md`);
    writeFileSync(
      rulesFile,
      `${rulesReport(title, results)}\n${measuredReport(measured, spec.abilities)}`,
    );
    for (const m of measured)
      stdout(
        `  as a guide: ${m.label.padEnd(11)} ${m.measure.abs} ABS, ${m.measure.gilda} gilda, effort ${m.measure.effort.toFixed(1)}, ch. ${m.measure.finish}, ${m.measure.errors ? `${m.measure.errors} simulator errors` : "valid"}`,
      );
    stdout(`The plans compared: ${rulesFile}`);

    // Every plan also as a standalone plan in the plans folder, to see in the app: a fixed id per
    // target, rule, sphere mode and start (a rerun replaces it), no spec (never re-solved).
    for (const { r, guide } of guides) {
      const key = planName(r, "-").toLowerCase();
      // Plan ids end in 6 hex digits: here a hash of the name, so a rerun keeps the id.
      const name = `${spec.targetId}-cli-${key}${suffix}`;
      const id = `${name}-${createHash("sha256").update(name).digest("hex").slice(0, 6)}`;
      const startNote = start ? `, from chapter ${start.chapter}` : "";
      const title = `${guide.title} (CLI planner, ${planName(r)}${startNote})`;
      const file: PlanFile = { name: title, guide: { ...guide, id, title } };
      writeFileSync(join(flags["plans-dir"], `${id}.json`), JSON.stringify(file, null, 2) + "\n");
    }
    stdout(
      `The plans as standalone plans: ${flags["plans-dir"]}/${spec.targetId}-cli-*${suffix}-*.json`,
    );

    if (flags.write !== undefined) {
      const chosen = guides.find(({ r }) => planName(r, "-") === flags.write);
      if (!chosen)
        throw new UsageError(
          `--write takes one of ${guides.map(({ r }) => planName(r, "-")).join(", ")}`,
        );
      const m = measurePlan(chosen.guide, spec.abilities);
      if (m.errors) throw new Error(`${flags.write}: the guide has ${m.errors} simulator errors`);
      const file: PlanFile = {
        name: chosen.guide.title,
        variant: spec.id.split("/")[1],
        guide: chosen.guide,
      };
      const path = planPath(chosen.guide.id);
      writeFileSync(path, JSON.stringify(file, null, 2) + "\n");
      stdout(`Wrote ${flags.write} to ${path}, in place of the plan in the tree.`);
    }
  },
});
