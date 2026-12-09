// A story plan solved in parts. A whole route of seven or eight weapons is too much for one solve:
// after ten minutes it is still 10–14% from its proven bound, while a stretch of two to four weapons
// solves to the end in seconds to a minute. So the route is cut at some of its weapons and each
// stretch is planned on its own, starting from the weapon as the part before left it, with what
// that part spent and the chapter it ended in carried over. Every part but the last only reaches
// its end weapon, and may leave a wanted ability for a later part. The parts' stages are then one
// plan, simulated as a whole.
import { freshState } from "@/lib/weapons/mechanics";
import {
  acquireSteps,
  alliesFrom,
  planPath,
  startByOf,
  startOptions,
  storyStages,
  type PlanRequest,
  type PlanResult,
  type SolveLog,
} from "./plan";
import { simulatePlan } from "./simulate";
import { getWeapon } from "./sources";
import { acquireChapter, acquireGilda, type Stage } from "./types";

/**
 * Ways to cut `route` into parts: each is the indices (ascending) of the weapons a new part starts
 * at. A cut every two build-ups, or every three, counted from the start or one weapon in. No
 * layout is best for every weapon (measured: the best of four per plan beats one for all), so the
 * generator solves a plan with several and keeps the best by its score. A route of up to three
 * weapons is not cut.
 */
export function cutLayouts(route: string[]): number[][] {
  const every = (step: number, first: number) => {
    const cuts: number[] = [];
    for (let i = first; i < route.length - 1; i += step) cuts.push(i);
    return cuts;
  };
  if (route.length <= 3) return [[]];
  const seen = new Set<string>();
  return [every(2, 2), every(3, 3), every(3, 2), every(2, 1)].filter((cuts) => {
    const key = cuts.join();
    return !seen.has(key) && !!seen.add(key);
  });
}

/**
 * Plans `req.route` (a story plan: `req.progression` set) in the parts `cuts` gives, and joins them
 * into one result. Without cuts it is `planPath`. The result has no saved solution: the parts
 * solve to the end too quickly to need a start.
 */
export async function planInParts(
  req: PlanRequest & { route: string[] },
  cuts: number[],
): Promise<PlanResult> {
  const route = req.route;
  if (!cuts.length || !req.progression) return planPath(req);
  const bounds = [0, ...cuts, route.length - 1];
  if (bounds.some((b, i) => i > 0 && b <= bounds[i - 1]))
    throw new Error(`cuts must be weapons inside the route, in order: ${cuts.join(", ")}`);
  const parts = bounds.length - 1;

  // The first weapon's chapter, for the whole plan's stage count (terms that go by position).
  const startOption = req.optimalStart
    ? startOptions(req.targetId, req.maxChapter, startByOf(req.progression)).find(
        (o) => o.weaponId === route[0],
      )
    : undefined;
  const startChapter = Math.max(
    alliesFrom(req.spBonus),
    startOption ? acquireChapter(startOption.acquire) : 1,
    req.progression.fromChapter ?? 1,
  );
  const stagesTotal = storyStages(route, startChapter, false, !!req.progression.firstStageSplit)
    .stageUnlock.length;

  const first = req.optimalStart ? freshState(getWeapon(route[0])) : req.start;
  let state = first;
  const spent = { abs: 0, gilda: 0 };
  const spentByChapter = Array<number>(9).fill(0);
  let chapter = 1;
  const stages: Stage[] = [];
  const stageChapters: number[] = [];
  const solves: SolveLog[] = [];
  let acquire: PlanResult["acquire"];
  let last: PlanResult | undefined;

  for (let n = 0; n < parts; n++) {
    const stretch = route.slice(bounds[n], bounds[n + 1] + 1);
    const final = n === parts - 1;
    const r = await planPath({
      ...req,
      start: state,
      optimalStart: n === 0 && !!req.optimalStart,
      targetId: stretch.at(-1)!,
      goal: final ? req.goal : { kind: "reach" },
      route: stretch,
      // What the plan may spend in all, less what the parts before spent.
      ...(req.maxGilda !== undefined ? { maxGilda: Math.max(0, req.maxGilda - spent.gilda) } : {}),
      warmStart: undefined,
      part: {
        route,
        index: bounds[n],
        stagesBefore: stageChapters.length,
        stagesTotal,
        spent: { ...spent },
        spentByChapter: [...spentByChapter],
        chapter,
      },
    });
    solves.push(...(r.solves ?? []));
    if (r.status !== "ok" || !r.plan || !r.simulation || !r.stageChapters)
      return {
        status: r.status === "ok" ? "infeasible" : r.status,
        alternatives: [],
        solves,
        message: `No plan for the part ${stretch.map((id) => getWeapon(id).name).join(" → ")}${r.message ? `: ${r.message}` : "."}`,
      };
    // A part that only reaches its end weapon closes with an empty stage on it: the next part's.
    const own = final ? r.plan.stages : r.plan.stages.slice(0, -1);
    if (own.length !== r.stageChapters.length)
      throw new Error(`part ${n + 1}: ${own.length} stages but ${r.stageChapters.length} chapters`);
    stages.push(...own);
    stageChapters.push(...r.stageChapters);
    if (n === 0) acquire = r.acquire;
    state = r.simulation.state;
    own.forEach((_, i) => {
      spentByChapter[r.stageChapters![i]] += r.simulation!.stages?.[i]?.cost.abs ?? 0;
    });
    spent.abs += r.simulation.cost.abs;
    spent.gilda += r.simulation.cost.gilda;
    chapter = Math.max(chapter, ...r.stageChapters);
    last = r;
  }

  const simulation = simulatePlan(first, { stages }, { spBonus: req.spBonus });
  if (acquire) {
    simulation.cost.gilda += acquireGilda(acquire);
    simulation.cost.steps += acquireSteps(acquire);
  }
  if (simulation.errors.length)
    return {
      status: "infeasible",
      alternatives: [],
      solves,
      message: `The parts don't join into a valid plan: ${simulation.errors[0]}`,
    };
  return {
    status: "ok",
    chain: stages.map((s) => s.weaponId),
    plan: { stages },
    simulation,
    stageChapters,
    alternatives: [],
    solves,
    ...(acquire ? { acquire } : {}),
    ...(last?.abilitiesMissing ? { abilitiesMissing: last.abilitiesMissing } : {}),
    ...(last?.statsShort ? { statsShort: last.statsShort } : {}),
  };
}
