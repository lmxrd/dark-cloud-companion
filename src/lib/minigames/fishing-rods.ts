// The fishing rods: their stats (from the game data), what the stats do (the game's formulas, read
// from its code by a decompilation; sources in .local/import-notes.md) and a suggested order to
// raise them in, as stages of targets. The order is this app's recommendation, not a game fact:
// Resilience and Strength first so fish stay on the line, then Flight for longer casts and so
// bigger fish (FP grows with length), then Grip, which makes those three count in full, and Luck.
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

// ─── what the stats do ────────────────────────────────────────────────────────────────────────────

/** The share of Flight, Strength and Resilience that counts at a Grip: 80% at 0, 100% at 100. */
export const gripShare = (grip: number) => 0.8 + grip / 500;

/** The stats as they count: Flight, Strength and Resilience times the Grip's share. */
export const effectiveStats = (stats: RodStats) => {
  const share = gripShare(stats.grip ?? 0);
  return {
    flight: (stats.flight ?? 0) * share,
    strength: (stats.strength ?? 0) * share,
    resilience: (stats.resilience ?? 0) * share,
  };
};

/** The longest cast, in the game's units, at an effective Flight. */
export const castDistance = (flight: number) => 280 + 1.2 * flight;

/** What a catch's length is multiplied by for a cast this far: 0.8 at 160 units, 1.2 at 400. */
export const sizeMultiplier = (distance: number) => 0.8 + (0.4 * (distance - 160)) / 240;

/** The share of a fish's pull that reaches the line at an effective Resilience. */
export const pullShare = (resilience: number) => 1 / (1 + Math.max(0, resilience - 10) / 45);

/** How likely a cast is to stay empty compared with a new rod's: 1 at Luck 0, 0.5 at 100. */
export const emptyCastWeight = (luck: number) => 1 - luck / 200;

/** The share of baits lost when a fish gets away, at a Luck: 30% at 0, 15% at 100. */
export const baitLoss = (luck: number) => Math.max(0, 0.3 - (3 * luck) / 2000);

/** What a rod's stats do, as the game works them out. */
export function rodEffects(stats: RodStats) {
  const eff = effectiveStats(stats);
  const distance = castDistance(eff.flight);
  return {
    grip: gripShare(stats.grip ?? 0),
    distance,
    size: sizeMultiplier(distance),
    strength: eff.strength,
    pull: pullShare(eff.resilience),
    emptyCasts: emptyCastWeight(stats.luck ?? 0),
    baitLoss: baitLoss(stats.luck ?? 0),
  };
}

// ─── the suggested order ──────────────────────────────────────────────────────────────────────────

/** A stage of the plan: the targets to reach, the first one the most important. */
export interface RodStage {
  targets: [stat: string, value: number][];
}

/** The same stages for both rods: the Lure Rod's catches earn twice the FP, so it gets there sooner. */
const STAGES: RodStage[] = [
  {
    targets: [
      ["resilience", 20],
      ["strength", 15],
    ],
  },
  {
    targets: [
      ["flight", 50],
      ["luck", 15],
    ],
  },
  {
    targets: [
      ["grip", 50],
      ["flight", 75],
      ["resilience", 40],
      ["strength", 30],
    ],
  },
  {
    targets: [
      ["flight", 99],
      ["grip", 99],
      ["luck", 50],
    ],
  },
  {
    targets: [
      ["resilience", 99],
      ["strength", 99],
      ["luck", 99],
    ],
  },
];

export const ROD_PLANS: Record<RodKind, RodStage[]> = { bait: STAGES, lure: STAGES };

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
