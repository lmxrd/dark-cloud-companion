// What a plan is like to follow, measured from the guide with the simulator: what it costs, how
// much of that is beyond what the story pays, how strong the weapon is chapter by chapter and when
// each wanted ability arrives. These numbers say whether a new plan is better to play than the one
// it would replace (see docs/planning.md, "Judging a plan run").
import { deriveBuild } from "../../src/lib/guide/derive.ts";
import type { Guide } from "../../src/lib/guide/types.ts";
import { isCoin } from "../../src/lib/planner/sources.ts";
import { ABS_PER_FLOOR, storyTotals } from "../../src/lib/planner/story.ts";
import { acquireGilda } from "../../src/lib/planner/types.ts";
import type { AbilityId } from "../../src/lib/game/weapons/schemas.ts";
import { beyondCombos } from "../../src/lib/game/weapons/damage.ts";

/** The chapters a plan's strength (`hits`) is listed for: where the plans differ (all end the same). */
export const STRENGTH_CHAPTERS = [2, 3, 4, 5, 6] as const;

export interface PlanMeasure {
  /** Simulator errors: a plan with any is not worth measuring further. */
  errors: number;
  abs: number;
  /** With the start weapon's price. */
  gilda: number;
  /** Earning effort: each step's ABS in floors' worth of its chapter. */
  effort: number;
  /** The most ABS spent by the end of a chapter beyond what the story has paid by then. */
  grind: number;
  /** The same for gilda. */
  farm: number;
  /** The chapter of the last step. */
  finish: number;
  steps: number;
  /** Side weapons synthed as spheres. */
  spheres: number;
  /** Stat items synthed straight onto a weapon before the final one. */
  loose: number;
  /** Ability coins, with the chapter each is bought in. */
  coins: { name: string; chapter: number }[];
  /**
   * The share of the enemies of the next chapter's first floor that take more than three full combos from the weapon
   * held at the end of each of `STRENGTH_CHAPTERS` (`beyondCombos`, src/lib/game/weapons/damage.ts: the
   * game's damage formula, Attack and every element against each enemy); less is stronger.
   * Undefined before the plan's first step.
   */
  beyond: (number | undefined)[];
  /** The chapter each wanted ability is first on the weapon (9: never). */
  abilities: Partial<Record<AbilityId, number>>;
}

export function measurePlan(guide: Guide, wanted: readonly AbilityId[] = []): PlanMeasure {
  const d = deriveBuild(guide);
  const work = guide.steps.filter((s) => s.build);
  const final = work.at(-1)?.build!.weaponId;
  const chapter = (s: { chapterId?: string }) => Number(s.chapterId ?? 8);
  const start = acquireGilda(guide.build?.acquire);

  const abs = Array<number>(9).fill(0);
  const gilda = Array<number>(9).fill(0);
  let effort = 0;
  let paidStart = false;
  for (const s of guide.steps) {
    const cost = d.steps.get(s.id)?.cost;
    if (!cost) continue;
    const c = chapter(s);
    abs[c] += cost.abs;
    gilda[c] += cost.gilda + (paidStart ? 0 : start);
    paidStart = true;
    effort += cost.abs / (ABS_PER_FLOOR[c] || 1);
  }
  let spentAbs = 0;
  let spentGilda = 0;
  let grind = 0;
  let farm = 0;
  for (let c = 1; c <= 8; c++) {
    spentAbs += abs[c];
    spentGilda += gilda[c];
    grind = Math.max(grind, spentAbs - storyTotals.abs[c]);
    farm = Math.max(farm, spentGilda - storyTotals.gilda[c]);
  }

  const beyond = STRENGTH_CHAPTERS.map((c) => {
    const last = work.filter((s) => chapter(s) <= c).at(-1);
    const stats = last && d.steps.get(last.id)?.stats;
    return stats ? beyondCombos(last.build!.weaponId, stats, c + 1) : undefined;
  });
  const abilities: Partial<Record<AbilityId, number>> = {};
  for (const ability of wanted) {
    const first = work.find((s) => d.steps.get(s.id)?.abilities.includes(ability));
    abilities[ability] = first ? chapter(first) : 9;
  }

  let spheres = 0;
  let loose = 0;
  const coins: PlanMeasure["coins"] = [];
  for (const s of work)
    for (const u of s.build!.synths) {
      if (u.kind === "sphere") spheres++;
      else if (isCoin(u))
        for (let n = 0; n < u.count; n++) coins.push({ name: u.name, chapter: chapter(s) });
      else if (s.build!.weaponId !== final) loose += u.count;
    }

  return {
    errors: d.errors.length + [...d.steps.values()].reduce((n, s) => n + s.errors.length, 0),
    abs: Math.round(d.total.abs),
    // The derived total already has the start weapon's price in it (the steps' costs do not).
    gilda: Math.round(d.total.gilda),
    effort,
    grind: Math.round(grind),
    farm: Math.round(farm),
    finish: work.length ? chapter(work.at(-1)!) : 0,
    steps: guide.steps.length,
    spheres,
    loose,
    coins,
    beyond,
    abilities,
  };
}
