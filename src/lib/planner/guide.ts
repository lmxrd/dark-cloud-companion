// A plan of the builder as a guide: its stages placed on the story in the chapters the builder
// chose, side weapons' items shared out the tidy way. A built-in plan (the CLI writes it into the
// tree) or the player's own (the planner page). Pure: runs in the browser as well as in Node.
import { planResultToGuide } from "@/lib/guide/fromPlan";
import { guide as guideSchema, type Guide } from "@/lib/guide/types";
import { names } from "@/lib/gamedata";
import { num } from "@/lib/format";
import { getWeapon } from "@/lib/planner/sources";
import { simulatePlan } from "@/lib/planner/simulate";
import { placeResult } from "@/lib/planner/timeline";
import type { PlanResult } from "@/lib/planner/plan";
import { freshState } from "@/lib/weapons/mechanics";
import { deriveBuild, problems } from "@/lib/guide/derive";
import { storyTotals } from "@/lib/planner/story";
import { RULE, risingFloor, startState, STEPS, type BuildResult } from "./build";

export interface GuideInfo {
  /** Default: a new id. */
  id?: string;
  title: string;
  /** Default `builtin`: a built-in plan (the CLI's); the planner page makes the player's own. */
  kind?: Guide["kind"];
  /** In place of the description made from the plan. */
  description?: string;
  /** The plan's label, first in the description ("Balanced"). */
  label: string;
  /** What the plan aims for, second in the description ("maxed stats"). */
  goal?: string;
  spBonus: number;
}

/** Whether ABS spent per chapter (index = chapter) rises as `risingFloor` asks, from `first` on. */
export function loadRises(load: number[], first: number): boolean {
  const spent = load.map((abs) => ({ abs }));
  for (let c = first + 1; c <= 7; c++) if (load[c] + 1 < risingFloor(spent, c, first)) return false;
  return true;
}

/** ABS (or gilda) a guide spends in each chapter (index = chapter), prepare steps included. */
export function guideLoad(g: Guide, what: "abs" | "gilda" = "abs"): number[] {
  const d = deriveBuild(g);
  const load = Array<number>(9).fill(0);
  for (const s of g.steps) load[Number(s.chapterId ?? 8)] += d.steps.get(s.id)?.cost[what] ?? 0;
  return load;
}

/**
 * Whether the guide never spends more ABS and gilda by the end of a chapter than the plan as built
 * did, or than the story has paid by then (the passes move spending earlier, never past either).
 */
function withinStory(g: Guide, r: BuildResult): boolean {
  const before = r.start.chapter > 2 ? r.start.chapter - 1 : 0;
  for (const what of ["abs", "gilda"] as const) {
    const load = guideLoad(g, what);
    let spent = 0;
    let built = 0;
    for (let c = r.start.chapter; c <= 8; c++) {
      spent += load[c];
      built += r.spent[c]?.[what] ?? 0;
      const paid = storyTotals[what][c] - (before ? storyTotals[what][before] : 0);
      if (spent > Math.max(paid, built) + 1) return false;
    }
  }
  return true;
}

/**
 * The plan as a built-in guide (`kind: "builtin"`), placed on the story. As the solver's story
 * plans, what can be done earlier on a weapon is moved into an earlier step (`splitStepsEarly`), as
 * far as each chapter still costs at least the one before (`rising`, unless the plan was built
 * without it) and the simulator agrees; otherwise the plan as built. (Side weapons made ahead are
 * the app's to suggest, in Combine plans, never part of the plan.)
 */
export function resultToGuide(r: BuildResult, info: GuideInfo): Guide {
  const first = r.start.chapter;
  const budget = {
    absGrindShare: 0,
    gildaGrindShare: 0,
    ...(first > 2 ? { fromChapter: first } : {}),
  };
  const split = guideOf(r, info, { splitEarly: budget });
  const ok =
    !problems(deriveBuild(split)) && withinStory(split, r) && loadRises(guideLoad(split), first);
  return ok ? split : guideOf(r, info, {});
}

function guideOf(
  r: BuildResult,
  info: GuideInfo,
  passes: Pick<Parameters<typeof planResultToGuide>[0], "splitEarly">,
): Guide {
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
  const description =
    info.description ??
    [
      info.label,
      ...(info.goal ? [info.goal] : []),
      // (A plan in chapter 8 alone, Gilda max, spreads nothing over the story.)
      r.steps.every((x) => x.chapter === 8)
        ? `built by the CLI planner (steps: ${STEPS})`
        : `built by the CLI planner (steps: ${STEPS}; ${RULE})`,
      `from ${getWeapon(stages[0].weaponId).name}`,
      `done after ${names.sections[done.sectionId]} (chapter ${done.chapter})`,
      `${num(abs)} ABS · ${num(gilda)} gilda`,
    ].join(" · ");
  return guideSchema.parse(
    planResultToGuide({
      ...(info.id ? { id: info.id } : {}),
      title: info.title,
      description,
      kind: info.kind ?? "builtin",
      result,
      start,
      spBonus: info.spBonus,
      ...(r.acquire ? { acquire: r.acquire } : {}),
      ...((info.kind ?? "builtin") === "builtin" ? { createdAt: 0 } : {}),
      placement,
      tidySpheres: true,
      ...passes,
    }),
  );
}
