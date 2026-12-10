// A plan of the CLI's builder as a guide, the way the solver's plans become guides
// (scripts/planner/plan-one.ts): its stages placed on the story in the chapters the builder chose,
// side weapons' items shared out the tidy way. To measure it beside the committed plan and to write
// it into the tree as a built-in plan. Pure: runs in the browser as well as in Node.
import { planResultToGuide } from "@/lib/guide/fromPlan";
import { guide as guideSchema, type Guide } from "@/lib/guide/types";
import { names } from "@/lib/gamedata";
import { num } from "@/lib/format";
import { getWeapon } from "@/lib/planner/sources";
import { simulatePlan, unfilled } from "@/lib/planner/simulate";
import type { Stage } from "@/lib/planner/types";
import { chapters } from "@/lib/data";
import { placeResult } from "@/lib/planner/timeline";
import type { PlanResult } from "@/lib/planner/plan";
import { freshState } from "@/lib/weapons/mechanics";
import { deriveBuild, problems } from "@/lib/guide/derive";
import { storyTotals } from "@/lib/planner/story";
import { RULES, risingFloor, SPHERE_MODES, startState, STEPS, type BuildResult } from "./build.ts";

export interface GuideInfo {
  id: string;
  title: string;
  /** The plan's label, first in the description ("Balanced"). */
  label: string;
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
 * the app's to suggest, Combine plans, not part of the plan.)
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
    !problems(deriveBuild(split)) &&
    withinStory(split, r) &&
    (!r.rising || loadRises(guideLoad(split), first));
  return ok ? split : guideOf(r, info, {});
}

const keyOf = (r: unknown) => JSON.stringify(r);

/**
 * The plan's stages with the spheres whose side weapons were made ahead (`prepares`) marked
 * `prepared` and `itemsHere`: the first such sphere after the chapter it was made in.
 */
function markPrepared(r: BuildResult, stages: Stage[]): Stage[] {
  const out = structuredClone(stages);
  for (const p of r.prepares) {
    const key = keyOf(p.recipe);
    let found = false;
    for (let i = 0; i < out.length && !found; i++) {
      if (r.steps[i].chapter <= p.chapter) continue;
      out[i].synths = out[i].synths.map((u) => {
        if (found || u.kind !== "sphere" || u.prepared || keyOf(unfilled(u.recipe)) !== key)
          return u;
        found = true;
        return { ...u, prepared: true, itemsHere: true };
      });
    }
  }
  return out;
}

/** A prepare step for each side weapon made ahead, at the end of its chapter, before its use. */
function addPrepareSteps(g: Guide, r: BuildResult): Guide {
  if (!r.prepares.length) return g;
  const steps = [...g.steps];
  const taken = new Map<string, number>();
  const ids = new Set(steps.map((s) => s.id));
  for (const p of [...r.prepares].sort((a, b) => a.chapter - b.chapter)) {
    const key = keyOf(p.recipe);
    // The step that synths it: the first with a sphere made ahead from this recipe not yet given
    // its prepare step.
    let seen = 0;
    const use = steps.findIndex((s) => {
      if (!s.build || Number(s.chapterId) <= p.chapter) return false;
      for (const u of s.build.synths)
        if (u.kind === "sphere" && u.prepared && u.itemsHere && keyOf(unfilled(u.recipe)) === key)
          if (seen++ >= (taken.get(key) ?? 0)) return true;
      return false;
    });
    if (use < 0) continue;
    taken.set(key, (taken.get(key) ?? 0) + 1);
    const weaponId = steps[use].build!.weaponId;
    let at = steps.findIndex((s) => Number(s.chapterId ?? 8) > p.chapter);
    if (at < 0 || at > use) at = use;
    let id = `prep-${weaponId}-${p.chapter}`;
    for (let n = 2; ids.has(id); n++) id = `prep-${weaponId}-${p.chapter}-${n}`;
    ids.add(id);
    steps.splice(at, 0, {
      id,
      title: `Spheres for ${getWeapon(weaponId).name}`,
      notes: "",
      chapterId: chapterIdOf(p.chapter),
      entries: [],
      prepare: { weaponId, recipes: [p.recipe] },
    });
  }
  return { ...g, steps };
}

const chapterIdOf = (n: number) => chapters.find((c) => c.number === n)?.id ?? String(n);

function guideOf(
  r: BuildResult,
  info: GuideInfo,
  passes: Pick<Parameters<typeof planResultToGuide>[0], "splitEarly">,
): Guide {
  const stages = markPrepared(
    r,
    r.steps.map(({ weaponId, levelTo, synths }) => ({ weaponId, levelTo, synths })),
  );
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
    addPrepareSteps(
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
        ...passes,
      }),
      r,
    ),
  );
}
