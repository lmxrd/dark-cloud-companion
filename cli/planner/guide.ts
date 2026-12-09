// A plan of the CLI's builder as a guide, the way the solver's plans become guides
// (scripts/planner/plan-one.ts): its stages placed on the story in the chapters the builder chose,
// side weapons' items shared out the tidy way. To measure it beside the committed plan and to write
// it into the tree as a built-in plan. Pure: runs in the browser as well as in Node.
import { planResultToGuide } from "@/lib/guide/fromPlan";
import { guide as guideSchema, type Guide } from "@/lib/guide/types";
import { names } from "@/lib/gamedata";
import { num } from "@/lib/format";
import { getWeapon } from "@/lib/planner/sources";
import { simulatePlan } from "@/lib/planner/simulate";
import { placeResult } from "@/lib/planner/timeline";
import type { PlanResult } from "@/lib/planner/plan";
import { freshState } from "@/lib/weapons/mechanics";
import { RULES, SPHERE_MODES, startState, STEPS, type BuildResult } from "./build.ts";

export interface GuideInfo {
  id: string;
  title: string;
  /** The plan's label, first in the description ("Balanced"). */
  label: string;
  spBonus: number;
}

/** The plan as a built-in guide (`kind: "builtin"`), placed on the story. */
export function resultToGuide(r: BuildResult, info: GuideInfo): Guide {
  const stages = r.steps.map(({ weaponId, levelTo, synths }) => ({ weaponId, levelTo, synths }));
  const start = r.acquire
    ? freshState(getWeapon(stages[0].weaponId))
    : startState(r.start, info.spBonus);
  const simulation = simulatePlan(start, { stages }, { spBonus: info.spBonus });
  const route = [...new Set(stages.map((s) => s.weaponId))];
  const result: PlanResult = {
    status: "ok",
    chain: route,
    plan: { stages },
    simulation,
    alternatives: [],
    ...(r.acquire ? { acquire: r.acquire } : {}),
    stageChapters: r.steps.map((s) => s.chapter),
  };
  const placement = placeResult(result, "story", r.start.chapter);
  const done = placement.at(-1)!;
  const abs = r.spent.reduce((n, x) => n + x.abs, 0);
  const gilda = r.spent.reduce((n, x) => n + x.gilda, 0);
  const description = [
    info.label,
    "maxed stats",
    `built by the CLI planner (steps: ${STEPS}; rule ${r.rule}: ${RULES[r.rule]}; side weapons: ${SPHERE_MODES[r.spheres]})`,
    `from ${getWeapon(stages[0].weaponId).name}`,
    `done after ${names.sections[done.sectionId]} (chapter ${done.chapter})`,
    `${num(abs)} ABS · ${num(gilda)} gilda`,
  ].join(" · ");
  return guideSchema.parse(
    planResultToGuide({
      id: info.id,
      title: info.title,
      description,
      kind: "builtin",
      result,
      start,
      spBonus: info.spBonus,
      ...(r.acquire ? { acquire: r.acquire } : {}),
      createdAt: 0,
      placement,
      tidySpheres: true,
    }),
  );
}
