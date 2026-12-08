// Solves one predefined plan (see plans.config.ts) into a built-in guide: the planner run, the
// placement on the story and the guide text. Used by predefined.ts and
// the planner benches.
import { planResultToGuide } from "../../src/lib/guide/fromPlan.ts";
import { guide as guideSchema, type Guide } from "../../src/lib/guide/types.ts";
import {
  planPath,
  type PlanRequest,
  type PlanResult,
  type SavedSolution,
  type SolveLog,
} from "../../src/lib/planner/plan.ts";
import { cutLayouts, planInParts } from "../../src/lib/planner/parts.ts";
import { placeResult, storyGilda } from "../../src/lib/planner/timeline.ts";
import { names } from "../../src/lib/gamedata/index.ts";
import { getWeapon } from "../../src/lib/planner/sources.ts";
import { freshState } from "../../src/lib/weapons/mechanics.ts";
import type { PlanSpec } from "./plans-config.ts";
import { num } from "../../src/lib/format.ts";

/** One exact solve in the log: margin, limit, when the first plan came, the gap at the end. */
const solveText = (s: SolveLog) => {
  const st = s.stats;
  const parts = [
    `${Math.round(st?.seconds ?? 0)}/${s.limit}s`,
    st?.firstSec !== undefined ? `first plan ${st.firstSec.toFixed(1)}s` : "no plan",
    `${st?.improvements ?? 0} better${st?.lastSec !== undefined ? ` (last ${st.lastSec.toFixed(0)}s)` : ""}`,
    ...(st?.gap !== undefined ? [`gap ${(100 * st.gap).toFixed(2)}%`] : []),
    ...(st?.start ? [`start ${st.start.matched}/${st.start.given}`] : []),
  ];
  return `\n      solve (margin ${s.margin}): ${s.status} · ${parts.join(" · ")}`;
};

/** A plan's runs: one for each way of cutting its route into parts, or the one solve. */
export const layoutsOf = (spec: PlanSpec): (number[] | undefined)[] =>
  spec.flow === "progression" && spec.route ? cutLayouts(spec.route) : [undefined];

/** Solves one configured plan into a guide; `timeLimitSec` bounds each exact solve (wall clock). */
export async function planOne(
  spec: PlanSpec,
  // Used where a plan's config sets no limit of its own (the built-in ones all do).
  timeLimitSec = 30,
  /** The committed plan's solver values: the exact solve starts from them (see `PlanRequest`). */
  warmStart?: SavedSolution,
  /** Where to cut the route into parts (one of `cutLayouts`); none: one solve. */
  cuts?: number[],
  /** `split: false` leaves the guide as the solver gave it: a work step a stage (for tests). */
  { split = true }: { split?: boolean } = {},
): Promise<{ guide: Guide; log: string; result: PlanResult }> {
  const target = getWeapon(spec.targetId);
  const maxChapter = spec.maxChapter;
  const request: PlanRequest = {
    // optimalStart picks the cheapest acquirable weapon in the line; the start field is unused.
    start: freshState(target),
    optimalStart: true,
    targetId: spec.targetId,
    objective: spec.objective,
    goal: spec.goal === "max" ? { kind: "max" } : { kind: "reach" },
    maxChapter,
    spBonus: spec.spBonus,
    // Never spend more than the story has paid out by the end of the chapter (unless any gilda goes).
    // (No budget at all rather than an infinite one, which would still add a row to the model.)
    maxGilda: spec.anyGilda
      ? spec.maxGilda
      : Math.min(spec.maxGilda ?? Infinity, storyGilda(maxChapter)),
    abilities: spec.abilities,
    abilitySource: spec.abilitySource,
    itemSets: spec.itemSets,
    ...(spec.flow === "progression" ? { progression: spec.progression } : {}),
    // Generation is one-off, so let the exact solves run longer than the interactive default.
    timeLimitSec: spec.timeLimitSec ?? timeLimitSec,
    ...(warmStart ? { warmStart } : {}),
    ...(spec.exactChains !== undefined ? { exactChains: spec.exactChains } : {}),
  };
  // A story plan on a fixed route is solved in the parts `cuts` gives (see planner/parts.ts).
  const result = spec.route
    ? await planInParts(
        { ...request, route: spec.route },
        spec.flow === "progression" ? (cuts ?? []) : [],
      )
    : await planPath(request);
  if (result.status !== "ok")
    throw new Error(
      `${spec.id}: planning failed (${result.status}${result.message ? `: ${result.message}` : ""})`,
    );
  if (result.abilitiesMissing?.length)
    throw new Error(`${spec.id}: missing abilities ${result.abilitiesMissing.join(", ")}`);
  const stages = result.plan!.stages;
  // Following the story, each stage stays in the chapter the planner put it in.
  const placement = placeResult(result, spec.flow === "progression" ? "story" : spec.flow);
  const done = placement.at(-1)!;
  const grind = placement.reduce((n, p) => n + p.grindAbs, 0);
  const farm = placement.reduce((n, p) => n + p.grindGilda, 0);
  const start = freshState(getWeapon(stages[0].weaponId));
  const cost = result.simulation!.cost;
  const startName = getWeapon(start.weaponId).name;
  const description = [
    spec.label,
    spec.goal === "max" ? "maxed stats" : "reach the weapon",
    ...(spec.abilities.length
      ? [
          `${spec.abilities.length} abilities (${spec.abilitySource === "spheres" ? "side-weapon spheres first" : "cheapest of spheres and coins"})`,
        ]
      : []),
    `optimal start (${startName})`,
    `done after ${names.sections[done.sectionId]} (chapter ${done.chapter})`,
    grind ? `${num(grind)} ABS to grind` : "no ABS grinding",
    ...(farm ? [`${num(farm)} gilda to farm`] : []),
  ].join(" · ");
  // Gilda max is outside the story: everything is unlocked, as in chapter 8, so every step is a
  // chapter 8 step (the description still says what the story would have paid by then).
  const outside = spec.flow !== "progression" && !!spec.anyGilda && maxChapter === 8;
  const guide = guideSchema.parse(
    planResultToGuide({
      id: spec.id,
      title: `${target.name} — ${spec.label}`,
      description,
      kind: "builtin",
      result,
      start,
      spBonus: spec.spBonus,
      acquire: result.acquire,
      createdAt: 0,
      ...(outside ? { chapter: 8 } : { placement }),
      prepareSpheres: !!spec.prepareSpheres,
      ...(spec.flow === "progression"
        ? {
            tidySpheres: true,
            ...(split
              ? {
                  splitEarly: {
                    absGrindShare: spec.progression.absGrindShare ?? spec.progression.grindShare,
                    gildaGrindShare:
                      spec.progression.gildaGrindShare ?? spec.progression.grindShare,
                    ...(spec.progression.coinsFrom
                      ? { coinsFrom: spec.progression.coinsFrom }
                      : {}),
                  },
                }
              : {}),
          }
        : {}),
    }),
  );
  const log = `${spec.id} — from ${startName} · ${cost.abs} ABS · ${cost.gilda} gilda · ${cost.steps} steps · done ch${done.chapter} ${done.sectionId} · grind ${grind} ABS / ${farm} gilda${(result.solves ?? []).map(solveText).join("")}`;
  return { guide, log, result };
}
