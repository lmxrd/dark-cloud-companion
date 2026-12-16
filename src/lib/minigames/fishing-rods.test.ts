import { expect, test } from "vitest";
import {
  baitLoss,
  castDistance,
  effectiveStats,
  gripShare,
  pullShare,
  ROD_PLANS,
  rodAdvice,
  rodEffects,
  rodStats,
  sizeMultiplier,
  startStats,
  statsOf,
} from "./fishing-rods";

test("a new rod starts with the game data's values, saved stats over them", () => {
  expect(startStats("bait")).toEqual({ flight: 12, strength: 4, resilience: 6, grip: 1, luck: 2 });
  expect(startStats("lure")).toEqual({ flight: 14, strength: 7, resilience: 3, grip: 1, luck: 1 });
  expect(statsOf("bait", { luck: 20 }).luck).toBe(20);
  expect(statsOf("bait", { luck: 20 }).flight).toBe(12);
});

test("a new Bait Rod: Resilience first, the whole first stage's FP", () => {
  // Resilience 6 → 20 is 14 short, Strength 4 → 15 is 11 short.
  expect(rodAdvice("bait", startStats("bait"))).toEqual({
    stage: 0,
    stages: 5,
    next: "resilience",
    fpToStageEnd: 2500,
    targets: { resilience: 20, strength: 15 },
  });
});

test("the stat furthest short comes next, and a finished stage moves on", () => {
  const stats = { ...startStats("bait"), resilience: 20, strength: 15 };
  const a = rodAdvice("bait", stats);
  expect(a.stage).toBe(1);
  expect(a.next).toBe("flight");
  expect(a.fpToStageEnd).toBe((38 + 13) * 100);
  expect(rodAdvice("lure", startStats("lure")).next).toBe("resilience");
});

test("the game's formulas: Grip scales three stats, Flight the size, Luck bites and bait", () => {
  expect(gripShare(0)).toBe(0.8);
  expect(gripShare(100)).toBe(1);
  // The sheet's example: Flight 67 at Grip 42 counts as 59.
  expect(Math.floor(effectiveStats({ flight: 67, grip: 42 }).flight)).toBe(59);
  // Flight 100 at Grip 100: a cast of 400 and fish 1.2 times as long.
  const maxed = rodEffects({ flight: 100, strength: 100, resilience: 100, grip: 100, luck: 100 });
  expect(maxed.distance).toBe(400);
  expect(maxed.size).toBeCloseTo(1.2);
  expect(maxed.pull).toBeCloseTo(1 / 3);
  expect(maxed.emptyCasts).toBe(0.5);
  expect(maxed.baitLoss).toBeCloseTo(0.15);
  // A new rod: no help from Resilience under 10, a full 30% of bait lost.
  expect(pullShare(6 * 0.802)).toBe(1);
  expect(baitLoss(0)).toBe(0.3);
  expect(sizeMultiplier(castDistance(0))).toBe(1);
});

test("past every stage there is nothing next", () => {
  const maxed = Object.fromEntries(rodStats.map((s) => [s.id, s.maxValue]));
  expect(rodAdvice("bait", maxed)).toEqual({ stage: 5, stages: 5, fpToStageEnd: 0, targets: {} });
  // Every target is within the game's cap.
  for (const stages of Object.values(ROD_PLANS))
    for (const s of stages) for (const [, v] of s.targets) expect(v).toBeLessThanOrEqual(99);
});
