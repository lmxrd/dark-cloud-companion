import { expect, test } from "vitest";
import { ROD_PLANS, rodAdvice, rodStats, startStats, statsOf } from "./fishing-rods";

test("a new rod starts with the game data's values, saved stats over them", () => {
  expect(startStats("bait")).toEqual({ flight: 12, strength: 4, resilience: 6, grip: 1, luck: 2 });
  expect(startStats("lure")).toEqual({ flight: 14, strength: 7, resilience: 3, grip: 1, luck: 1 });
  expect(statsOf("bait", { luck: 20 }).luck).toBe(20);
  expect(statsOf("bait", { luck: 20 }).flight).toBe(12);
});

test("a new Bait Rod: Resilience first, the whole first stage's FP", () => {
  // Resilience 6 → 10 and Luck 2 → 6 are both 4 short; Resilience is listed first.
  expect(rodAdvice("bait", startStats("bait"))).toEqual({
    stage: 0,
    stages: 4,
    next: "resilience",
    fpToStageEnd: 1000,
    targets: { resilience: 10, luck: 6, strength: 6 },
  });
});

test("the stat furthest short comes next, and a finished stage moves on", () => {
  const stats = { ...startStats("bait"), resilience: 10, luck: 6, strength: 6 };
  const a = rodAdvice("bait", stats);
  expect(a.stage).toBe(1);
  expect(a.next).toBe("luck");
  expect(a.fpToStageEnd).toBe((24 + 15 + 14) * 100);
  expect(rodAdvice("lure", startStats("lure")).next).toBe("resilience");
});

test("past every stage there is nothing next", () => {
  const maxed = Object.fromEntries(rodStats.map((s) => [s.id, s.maxValue]));
  expect(rodAdvice("bait", maxed)).toEqual({ stage: 4, stages: 4, fpToStageEnd: 0, targets: {} });
  // Every target is within the game's cap.
  for (const stages of Object.values(ROD_PLANS))
    for (const s of stages) for (const [, v] of s.targets) expect(v).toBeLessThanOrEqual(99);
});
