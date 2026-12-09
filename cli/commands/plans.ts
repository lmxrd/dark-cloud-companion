// `cli plans`: the CLI's own planner, working backwards from the finished weapon (cli/planner/).
// Balanced plans on the route of plans.config.ts. It reports what the route needs (the backward
// pass) and a plan built greedily under each rule for spreading the work over the chapters.
// `pnpm plans` keeps the solver.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineCommand, UsageError } from "@stdx/cli";
import { names } from "@/lib/gamedata";
import { expandPlans, parsePlansConfig } from "../../scripts/planner/plans-config.ts";
import { plansConfig } from "../../scripts/planner/plans.config.ts";
import { routeNeeds, statTotal } from "../planner/needs.ts";
import { sphereDates } from "../planner/dates.ts";
import { buildGreedy, RULES, type BuildResult, type Rule, type Start } from "../planner/greedy.ts";
import { buildReport, needsReport, rulesReport } from "../planner/report.ts";

/** `--from-chapter` and `--from-weapon` as a start, checked: a route weapon, a chapter to finish in. */
function parseStart(
  route: string[],
  chapter: string | undefined,
  weaponId: string | undefined,
  finishBy: number,
): Start | undefined {
  if (chapter === undefined) {
    if (weaponId !== undefined) throw new UsageError("--from-weapon needs --from-chapter");
    return undefined;
  }
  const c = Number(chapter);
  // Chapter 8: a Balanced build with everything on sale then, finished in chapter 8.
  if (!Number.isInteger(c) || c < 2 || c > Math.max(finishBy, 8))
    throw new UsageError(`--from-chapter must be a chapter from 2 to ${Math.max(finishBy, 8)}`);
  const id = weaponId ?? route[0];
  if (!route.includes(id))
    throw new UsageError(`--from-weapon must be a weapon of the route: ${route.join(", ")}`);
  return { chapter: c, weaponId: id };
}

/** The Balanced plans that follow a fixed route, by final weapon. */
const balanced = () =>
  expandPlans(parsePlansConfig(plansConfig)).filter((s) => s.route && s.id.endsWith("/balanced"));

export const plans = defineCommand({
  name: "plans",
  description: "Plan a Balanced build of a final weapon: what its route needs, and a greedy plan",
  examples: ["cli plans island-king", "cli plans island-king --out /tmp/plans"],
  args: [
    { name: "weapon", required: true, description: "The final weapon, by id (e.g. island-king)" },
  ],
  flags: {
    out: { type: "string", default: ".local/planner", description: "Where the reports go" },
    "from-chapter": {
      type: "string",
      description:
        "Start the plan in this chapter (2–8; 8: finished in chapter 8) instead of at the beginning",
    },
    "from-weapon": {
      type: "string",
      description: "With --from-chapter: the route weapon held then (default: the route's first)",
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

    const finishBy = spec.progression.finishBy ?? 7;
    const start = parseStart(spec.route!, flags["from-chapter"], flags["from-weapon"], finishBy);
    const opts = {
      route: spec.route!,
      wanted: spec.abilities,
      spBonus: spec.spBonus,
      finishBy,
      ...(start ? { start } : {}),
    };
    const suffix = start ? `-from-${start.chapter}-${start.weaponId}` : "";
    if (start)
      stdout(
        `From chapter ${start.chapter}, holding ${names.weapons[start.weaponId] ?? start.weaponId}:`,
      );
    const results: BuildResult[] = [];
    for (const rule of Object.keys(RULES) as Rule[]) {
      const built = await buildGreedy(opts, rule);
      results.push(built);
      writeFileSync(
        join(flags.out, `${spec.targetId}-greedy-${rule}${suffix}.md`),
        buildReport(title, built),
      );
      const abs = built.spent.reduce((s, x) => s + x.abs, 0);
      stdout(
        `Rule ${rule.padEnd(7)} ${built.finished !== undefined ? `finished in ch. ${built.finished}` : "not finished"}, ${Math.round(abs)} ABS${built.grind.abs || built.grind.gilda ? ` (grinding ${Math.round(built.grind.abs)} ABS, ${Math.round(built.grind.gilda)} gilda in the last chapter)` : ""}, ${built.errors.length ? `${built.errors.length} simulator errors` : "valid"}`,
      );
    }
    const rulesFile = join(flags.out, `${spec.targetId}-rules${suffix}.md`);
    writeFileSync(rulesFile, rulesReport(title, results));
    stdout(`The rules compared: ${rulesFile}`);
  },
});
