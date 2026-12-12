// The fishing rods: their stats (from the game data) and a suggested order to raise them in, as
// stages of targets. The order is this app's recommendation, not a game fact: Resilience first so
// the line stops snapping, then the Bait Rod's Luck above Resilience above Strength, and the Lure
// Rod's Luck and Strength level (its Resilience starts at 3); Grip is tried, Flight left alone.
import { fishing } from "@/lib/gamedata/fishing";
import type { RodKind, RodStats } from "@/lib/state/profiles";

export const rodStats = fishing.rodStats;

/** A rod's stats as they start on a new rod. */
export const startStats = (rod: RodKind): RodStats =>
  Object.fromEntries(
    rodStats.map((s) => [s.id, rod === "bait" ? s.startValue : s.lureRodStartValue]),
  );

/** A rod's stats: those saved, the new rod's for any not saved. */
export const statsOf = (rod: RodKind, saved: RodStats | undefined): RodStats => ({
  ...startStats(rod),
  ...saved,
});

/** A stage of the plan: the targets to reach, the first one the most important. */
export interface RodStage {
  targets: [stat: string, value: number][];
}

export const ROD_PLANS: Record<RodKind, RodStage[]> = {
  bait: [
    {
      targets: [
        ["resilience", 10],
        ["luck", 6],
        ["strength", 6],
      ],
    },
    {
      targets: [
        ["luck", 30],
        ["resilience", 25],
        ["strength", 20],
      ],
    },
    { targets: [["grip", 15]] },
    {
      targets: [
        ["luck", 99],
        ["resilience", 60],
        ["strength", 45],
      ],
    },
  ],
  lure: [
    {
      targets: [
        ["resilience", 10],
        ["luck", 7],
      ],
    },
    {
      targets: [
        ["luck", 30],
        ["strength", 30],
        ["resilience", 25],
      ],
    },
    {
      targets: [
        ["luck", 99],
        ["strength", 99],
        ["resilience", 60],
      ],
    },
  ],
};

const fpPerPoint = new Map(rodStats.map((s) => [s.id, s.fpPerPoint]));

/** Where a rod stands in its plan, and what to buy next. */
export interface RodAdvice {
  /** The stage being worked on, from 0; the plan's length when every stage is done. */
  stage: number;
  stages: number;
  /** The stat to raise next; undefined when the plan is done. */
  next?: string;
  /** FP to finish the current stage. */
  fpToStageEnd: number;
  /** Each stat's target in the current stage, when it has one. */
  targets: Record<string, number>;
}

/**
 * The first stage the rod hasn't reached, the stat furthest short of its target there (the first
 * listed on a tie), and the FP the stage still costs. Targets of finished stages count as reached.
 */
export function rodAdvice(rod: RodKind, stats: RodStats): RodAdvice {
  const plan = ROD_PLANS[rod];
  const short = (stage: RodStage) =>
    stage.targets
      .map(([stat, value]) => [stat, Math.max(0, value - (stats[stat] ?? 0))] as const)
      .filter(([, n]) => n > 0);
  const stage = plan.findIndex((s) => short(s).length > 0);
  if (stage < 0) return { stage: plan.length, stages: plan.length, fpToStageEnd: 0, targets: {} };
  const missing = short(plan[stage]);
  const most = Math.max(...missing.map(([, n]) => n));
  return {
    stage,
    stages: plan.length,
    next: missing.find(([, n]) => n === most)![0],
    fpToStageEnd: missing.reduce((sum, [stat, n]) => sum + n * (fpPerPoint.get(stat) ?? 100), 0),
    targets: Object.fromEntries(plan[stage].targets),
  };
}
