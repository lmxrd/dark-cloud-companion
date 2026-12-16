import { createHash } from "node:crypto";
// `cli plans make`: the planner (`planWeapon`, src/lib/planner/plan-weapon.ts), its options as flags. It
// reports what the route needs (the backward pass) and the plan, measured as a guide; `--builtin`
// plans as a built-in plan does (builtin-config.ts: Balanced, or Gilda max with `--variant`) and
// compares it with the one in the tree.
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { Writable } from "node:stream";
import { ProgressBar } from "@std/cli/unstable-progress-bar";
import { defineCommand, UsageError } from "@stdx/cli";
import { names } from "@/lib/gamedata";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { AbilityId, STAT_KEYS, type StatKey, type Stats } from "@/lib/weapons/schemas";
import { expandPlans, parsePlansConfig } from "../../src/lib/plans/config.ts";
import { plansConfig } from "../../src/lib/plans/builtin-config.ts";
import { sphereDates } from "@/lib/planner/build/dates";
import {
  ITEM_SETS,
  PlanOptionsError,
  planWeapon,
  resolveOptions,
  VARIANTS,
  type ItemSet,
  type PlanWeaponOptions,
  type ResolvedOptions,
  type Variant,
} from "@/lib/planner/plan-weapon";
import {
  buildReport,
  measuredReport,
  needsReport,
  rulesReport,
  type MeasuredPlan,
} from "../planner/report.ts";
import { resultToGuide } from "@/lib/planner/to-guide/guide";
import { Guide } from "@/lib/guide/types";
import { viewToPlan } from "@/lib/content/plan-view";
import { measurePlan } from "../../src/lib/plans/measure.ts";
import { PLANS_DIR } from "../../integrations/plans.ts";
import { planKey, planFileText, planPath, readAllPlanFiles } from "../planner/plan-files.ts";

const count = (flag: string, value: string) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new UsageError(`--${flag} must be a whole number`);
  return n;
};
/** A share from 0 to 1, as a decimal (0.25) or a fraction (1/4). */
const share = (flag: string, value: string) => {
  const [a, b] = value.split("/");
  const n = b === undefined ? Number(a) : Number(a) / Number(b);
  if (!(n >= 0 && n <= 1)) throw new UsageError(`--${flag} must be a share from 0 to 1`);
  return n;
};
const list = (value: string | undefined) => value?.split(",").filter(Boolean);
const statPairs = (flag: string, value: string | undefined): Partial<Stats> | undefined => {
  if (value === undefined) return undefined;
  const stats: Partial<Stats> = {};
  for (const pair of list(value)!) {
    const [k, v] = pair.split("=");
    if (!STAT_KEYS.includes(k as StatKey) || v === undefined)
      throw new UsageError(`--${flag} takes stat=value pairs of ${STAT_KEYS.join(", ")}`);
    stats[k as StatKey] = count(flag, v);
  }
  return stats;
};
const abilities = (flag: string, value: string | undefined): AbilityId[] | undefined => {
  if (value === "none") return [];
  const ids = list(value);
  const bad = ids?.find((a) => !AbilityId.safeParse(a).success);
  if (bad)
    throw new UsageError(`--${flag}: '${bad}' is not one of ${AbilityId.options.join(", ")}`);
  return ids as AbilityId[] | undefined;
};
const oneOf = <T extends string>(flag: string, value: string | undefined, all: readonly T[]) => {
  if (value !== undefined && !all.includes(value as T))
    throw new UsageError(`--${flag} must be one of ${all.join(", ")}`);
  return value as T | undefined;
};

/** The built-in plans of a variant (Balanced plans: those that follow a fixed route). */
const builtins = (variant: Variant) =>
  expandPlans(parsePlansConfig(plansConfig)).filter(
    (s) => s.id.endsWith(`/${variant}`) && (variant !== "balanced" || s.route),
  );

/**
 * A built-in plan's options (`--builtin`): the variant's, with a Balanced plan's route from the
 * config (with a start weapon cut there: it must be on it), its chapter to finish by and its
 * highest level on the way.
 */
function builtinOptions(target: string, variant: Variant, from?: string): PlanWeaponOptions {
  const spec = builtins(variant).find((s) => s.targetId === target);
  if (!spec)
    throw new UsageError(
      `No built-in ${variant} plan for '${target}'; the weapons are ${builtins(variant)
        .map((s) => s.targetId)
        .join(", ")}`,
    );
  if (variant === "gilda-max") return { target, variant };
  const route = spec.route!;
  if (from && !route.includes(from))
    throw new UsageError(`--from-weapon must be a weapon of the route: ${route.join(", ")}`);
  return {
    target,
    route: from ? route.slice(route.indexOf(from)) : route,
    ...(spec.toChapter ? { toChapter: spec.toChapter } : {}),
    ...(spec.maxLevel ? { maxLevel: spec.maxLevel } : {}),
  };
}

/** Shows how far planning is on standard error, when it is a terminal. */
function progressBar(): {
  onProgress?: (done: number, total: number) => void;
  stop: () => Promise<void>;
} {
  if (!process.stderr.isTTY) return { stop: async () => {} };
  let bar: ProgressBar | undefined;
  return {
    onProgress: (done, total) => {
      bar ??= new ProgressBar({
        max: total,
        writable: Writable.toWeb(process.stderr) as WritableStream<Uint8Array>,
        clear: true,
        formatter: (f) => `planning [${f.progressBar}] ${f.value}/${f.max} runs ${f.styledTime}`,
      });
      bar.value = done;
    },
    stop: async () => void (await bar?.stop()),
  };
}

/** The guide the planner made, saved as a plan file's plan. */
function toPlan(guide: Guide, variant?: string) {
  const plan = viewToPlan(guide, variant ? { variant } : {});
  if (!plan) throw new Error("the planner's guide has no weapon work");
  return plan;
}

export const make = defineCommand({
  name: "make",
  description:
    "Plan a weapon with the planner (planWeapon): what its route needs, the plan, and a report",
  examples: [
    "cli plans make island-king --builtin",
    "cli plans make grade-zero --abilities abs-up,wealth --end-stats at=200",
    "cli plans make island-king --builtin --from-chapter 6 --from-weapon cross-heinder --from-level 4",
    "cli plans make love --builtin --variant gilda-max",
  ],
  args: [
    { name: "weapon", required: true, description: "The target weapon, by id (e.g. island-king)" },
  ],
  flags: {
    builtin: {
      type: "boolean",
      description:
        "Plan as the built-in plan of the variant does (Balanced by default): its route, abilities, maximum stats (the other flags change them)",
    },
    route: {
      type: "string",
      description:
        "The build-up chain, weapon ids from the start weapon to the target (default: the longest)",
    },
    "from-chapter": { type: "string", description: "The first chapter to work in (default 2)" },
    "to-chapter": {
      type: "string",
      description: "The chapter the target is finished by the end of (default 7)",
    },
    "from-weapon": { type: "string", description: "The weapon held at the start, by id" },
    "from-level": {
      type: "string",
      description: "Its level (default +0; its SP taken as spent unless --from-sp is given)",
    },
    "from-sp": {
      type: "string",
      description: "SP it holds, not yet spent (default 0 with a level)",
    },
    "from-stats": {
      type: "string",
      description: "Its stats other than the base, e.g. at=40,fl=12",
    },
    "from-abilities": {
      type: "string",
      description: "Every ability it holds, e.g. poison,steal (default: its own)",
    },
    abilities: {
      type: "string",
      description:
        "Abilities wanted on the target, e.g. abs-up,wealth, or none (default: the variant's eight)",
    },
    "end-stats": {
      type: "string",
      description:
        "Stats wanted on the target, durability too, e.g. at=200,du=0,fl=120, or max (default: its maximum)",
    },
    floor: {
      type: "string",
      description:
        "The held weapon's least stats at each chapter's end but the last, as a share of its maximum, e.g. 0.25 or 1/4 (default: the variant's, 1/3 in Balanced)",
    },
    "coins-from": {
      type: "string",
      description:
        "The first chapter an ability's coin may be bought in (default: the planner decides)",
    },
    "recruit-late": {
      type: "boolean",
      description:
        "Donny is recruited late: buy Woody Tailor's Dark and Indestructible Coins up to chapter 4 (default: never)",
    },
    variant: { type: "string", description: `${VARIANTS.join(" or ")} (default balanced)` },
    items: {
      type: "string",
      description: `Item sets to buy from: ${ITEM_SETS.join(", ")} (default: the variant's, everyday in Balanced)`,
    },
    "start-gilda": { type: "string", description: "Gilda held at the start (default 0)" },
    "max-level": {
      type: "string",
      description:
        "The level a weapon on the way is kept to, a soft cap passed where cheaper or needed (default 6; the last weapon has no cap)",
    },
    "sp-bonus": {
      type: "string",
      description:
        "SP per level from the support ally, for the weapon kinds it helps (default the variant's, 1; 0: no ally)",
    },
    out: { type: "string", default: ".local/planner", description: "Where the reports go" },
    check: {
      type: "boolean",
      description: "Report only: write no plan into the plans folder",
    },
    "plans-dir": {
      type: "string",
      default: PLANS_DIR,
      description:
        "The plans folder: a built-in plan replaces the target's Balanced plan there; any other plan is written beside them as a standalone plan",
    },
  },
  async run({ args, flags, stdout }) {
    const target = args.weapon;
    const fromWeapon = flags["from-weapon"];
    const variant = oneOf("variant", flags.variant, VARIANTS);
    const kind: Variant = variant ?? "balanced";
    const base: PlanWeaponOptions = flags.builtin
      ? builtinOptions(target, kind, fromWeapon)
      : { target };
    const endStats =
      flags["end-stats"] === "max"
        ? getWeapon(target).maxStats
        : statPairs("end-stats", flags["end-stats"]);
    const wanted = abilities("abilities", flags.abilities);
    const fromStats = statPairs("from-stats", flags["from-stats"]);
    const fromAbilities = abilities("from-abilities", flags["from-abilities"]);
    const items = list(flags.items);
    if (items) for (const i of items) oneOf("items", i, ITEM_SETS);
    const start = {
      ...(fromWeapon ? { weapon: fromWeapon } : {}),
      ...(flags["from-level"] !== undefined
        ? { level: count("from-level", flags["from-level"]) }
        : {}),
      ...(flags["from-sp"] !== undefined ? { sp: count("from-sp", flags["from-sp"]) } : {}),
      ...(fromStats ? { stats: fromStats } : {}),
      ...(fromAbilities ? { abilities: fromAbilities } : {}),
    };
    const options: PlanWeaponOptions = {
      ...base,
      ...(flags.route ? { route: list(flags.route) } : {}),
      ...(Object.keys(start).length ? { start } : {}),
      ...(flags["from-chapter"] !== undefined
        ? { fromChapter: count("from-chapter", flags["from-chapter"]) }
        : {}),
      ...(flags["to-chapter"] !== undefined
        ? { toChapter: count("to-chapter", flags["to-chapter"]) }
        : {}),
      ...(wanted ? { abilities: wanted } : {}),
      ...(endStats ? { endStats } : {}),
      ...(flags.floor !== undefined ? { floor: share("floor", flags.floor) } : {}),
      ...(flags["coins-from"] !== undefined
        ? { coinsFrom: count("coins-from", flags["coins-from"]) }
        : {}),
      ...(flags["recruit-late"] ? { recruitLate: true } : {}),
      ...(variant ? { variant } : {}),
      ...(items ? { items: items as ItemSet[] } : {}),
      ...(flags["start-gilda"] !== undefined
        ? { startGilda: count("start-gilda", flags["start-gilda"]) }
        : {}),
      ...(flags["max-level"] !== undefined
        ? { maxLevel: count("max-level", flags["max-level"]) }
        : {}),
      ...(flags["sp-bonus"] !== undefined ? { spBonus: count("sp-bonus", flags["sp-bonus"]) } : {}),
    };
    let resolved: ResolvedOptions;
    try {
      resolved = resolveOptions(options);
    } catch (e) {
      if (e instanceof PlanOptionsError) throw new UsageError(e.message);
      throw e;
    }
    const later = resolved.start !== undefined;
    // The built-in plan itself: --builtin with no flag changing its options. It replaces the
    // target's plan of that variant in the plans folder; any other plan is written beside them.
    const builtin =
      !!flags.builtin &&
      JSON.stringify(resolved) === JSON.stringify(resolveOptions(builtinOptions(target, kind)));

    const targetName = names.weapons[target] ?? target;
    const kindName = kind === "gilda-max" ? "Gilda max" : "Balanced";
    const title = `${targetName} (${flags.builtin ? kindName : "custom"})`;
    if (resolved.routes) stdout(`Searching ${resolved.routes.length} routes`);
    mkdirSync(flags.out, { recursive: true });
    const name = `${target}${flags.builtin ? "-builtin" : ""}${kind !== "balanced" ? `-${kind}` : ""}${later ? `-from-${resolved.fromChapter}-${resolved.route[0]}` : ""}${resolved.floor !== resolveOptions(base).floor ? `-floor-${Math.round(resolved.floor * 100)}` : ""}${resolved.coinsFrom !== base.coinsFrom ? `-coins-${resolved.coinsFrom}` : ""}${resolved.recruitLate ? "-recruit-late" : ""}${resolved.spBonus !== resolveOptions(base).spBonus ? `-sp-${resolved.spBonus}` : ""}`;

    const bar = progressBar();
    const began = Date.now();
    const built = await planWeapon({
      ...options,
      ...(bar.onProgress ? { onProgress: bar.onProgress } : {}),
    });
    await bar.stop();
    // What the route needs: the route planned (the best one, when they are searched).
    stdout(`Route: ${built.options.route.map((w) => names.weapons[w] ?? w).join(" → ")}`);
    const needsFile = join(flags.out, `${name}-needs.md`);
    writeFileSync(needsFile, needsReport(title, built.needs, await sphereDates(resolved.spBonus)));
    stdout(`${built.needs.leastTotal} stat points at least. What the route needs: ${needsFile}`);
    const planFile = join(flags.out, `${name}.md`);
    writeFileSync(planFile, buildReport(title, built));
    const abs = built.spent.reduce((s, x) => s + x.abs, 0);
    stdout(
      `${built.finished !== undefined ? `Finished in chapter ${built.finished}` : "Not finished"}, ${Math.round(abs)} ABS${built.grind.abs || built.grind.gilda ? ` (grinding ${Math.round(built.grind.abs)} ABS, ${Math.round(built.grind.gilda)} gilda in the last chapter)` : ""}, ${built.errors.length ? `${built.errors.length} simulator errors` : "valid"}, in ${((Date.now() - began) / 1000).toFixed(1)} s. Report: ${planFile}`,
    );

    // The plan as a guide, measured beside JungleJim's and the plan in the tree (a built-in plan
    // from the beginning only: those start there).
    const planFiles = readAllPlanFiles();
    const spec = flags.builtin ? builtins(kind).find((s) => s.targetId === target) : undefined;
    const inTree = spec && planFiles.find((f) => planKey(f) === spec.id);
    const baseline = planFiles.find(
      (f) => f.variant === "junglejim" && f.guide.id.startsWith(`${target}-`),
    );
    const guide = Guide.parse(
      resultToGuide(built, {
        id: inTree?.guide.id ?? `${target}-cli`,
        title: inTree?.guide.title ?? `${targetName} — ${flags.builtin ? kindName : "custom"}`,
        label: spec?.label ?? "Custom",
        ...(STAT_KEYS.every((k) => resolved.endStats[k] >= getWeapon(target).maxStats[k])
          ? { goal: "maxed stats" }
          : {}),
        spBonus: resolved.spBonus,
      }),
    );
    const compare = flags.builtin && !later;
    const measured: MeasuredPlan[] = [
      ...(baseline && compare
        ? [{ label: "JungleJim", measure: measurePlan(baseline.guide, resolved.abilities) }]
        : []),
      ...(inTree && compare
        ? [{ label: "in the tree", measure: measurePlan(inTree.guide, resolved.abilities) }]
        : []),
      { label: "this plan", measure: measurePlan(guide, resolved.abilities) },
    ];
    const comparedFile = join(flags.out, `${name}-compared.md`);
    writeFileSync(
      comparedFile,
      `${rulesReport(title, [built])}\n${measuredReport(measured, resolved.abilities)}`,
    );
    for (const m of measured)
      stdout(
        `  as a guide: ${m.label.padEnd(11)} ${m.measure.abs} ABS, ${m.measure.gilda} gilda, effort ${m.measure.effort.toFixed(1)}, ch. ${m.measure.finish}, ${m.measure.errors ? `${m.measure.errors} simulator errors` : "valid"}`,
      );
    stdout(`Compared: ${comparedFile}`);

    if (flags.check) return;
    if (builtin) {
      const m = measured.at(-1)!.measure;
      if (m.errors) throw new Error(`the guide has ${m.errors} simulator errors; nothing written`);
      const path = join(flags["plans-dir"], basename(planPath(guide.id)));
      writeFileSync(path, planFileText(toPlan(guide, kind)));
      stdout(`Wrote the plan to ${path}, in place of the target's ${kindName} plan.`);
      return;
    }
    // Any other plan as a standalone plan in the plans folder, to see in the app: an id from its
    // name (a rerun replaces it), no spec (never made again).
    const planName = `${target}-cli${name.slice(target.length)}`;
    const id = `${planName}-${createHash("sha256").update(planName).digest("hex").slice(0, 6)}`;
    const standaloneTitle = `${guide.title} (CLI planner${later ? `, from chapter ${resolved.fromChapter}` : ""})`;
    const standalone = join(flags["plans-dir"], `${id}.json`);
    writeFileSync(standalone, planFileText(toPlan({ ...guide, id, title: standaloneTitle })));
    stdout(`As a standalone plan: ${standalone}`);
  },
});
