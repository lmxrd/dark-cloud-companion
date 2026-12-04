// What the weapon plans a player follows ask for together, against what the story pays. Each plan
// is made as if it had the whole story's ABS and gilda to itself; followed together they share it.
import { storyTotals } from "@/lib/planner/story";
import { deriveBuild, type DerivedBuild } from "./derive";
import type { Guide } from "./types";

export interface ChapterLoad {
  chapter: number;
  /** ABS and gilda the plans' steps up to this chapter cost, all together. */
  abs: number;
  gilda: number;
  /** What clearing every section once has paid by the end of the chapter. */
  storyAbs: number;
  storyGilda: number;
}

/** A weapon build placed on the story: every step is build work and has a chapter. */
export const isStoryPlan = (g: Guide): boolean =>
  !!g.build &&
  g.steps.length > 0 &&
  g.steps.every((s) => (s.build || s.buildUp || s.prepare) && s.chapterId);

/**
 * The plans' combined cost by the end of each chapter (from the first chapter any of them has a
 * step in), next to what the story has paid by then. Empty when no guide is a story plan.
 */
export function plansLoad(
  guides: Guide[],
  derive: (g: Guide) => DerivedBuild = deriveBuild,
): ChapterLoad[] {
  const abs = Array<number>(9).fill(0);
  const gilda = Array<number>(9).fill(0);
  let first = 9;
  for (const g of guides.filter(isStoryPlan)) {
    const d = derive(g);
    // The start weapon is paid for with the first step.
    const acquire = g.build!.acquire;
    let extra =
      acquire?.kind === "shop" ? acquire.price : acquire?.kind === "invent" ? acquire.gilda : 0;
    for (const s of g.steps) {
      const c = Number(s.chapterId);
      if (!(c >= 1 && c <= 8)) continue;
      const cost = d.steps.get(s.id)?.cost;
      abs[c] += cost?.abs ?? 0;
      gilda[c] += (cost?.gilda ?? 0) + extra;
      extra = 0;
      first = Math.min(first, c);
    }
  }
  const out: ChapterLoad[] = [];
  let sumAbs = 0;
  let sumGilda = 0;
  for (let c = 1; c <= 8; c++) {
    sumAbs += abs[c];
    sumGilda += gilda[c];
    if (c >= first)
      out.push({
        chapter: c,
        abs: Math.round(sumAbs),
        gilda: Math.round(sumGilda),
        storyAbs: storyTotals.abs[c],
        storyGilda: storyTotals.gilda[c],
      });
  }
  return out;
}
