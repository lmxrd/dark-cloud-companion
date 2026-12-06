// (A file of its own: see plan-story.test.ts.)
import { describe, expect, test } from "vitest";
import { freshState } from "@/lib/weapons/mechanics";
import { planPath, STORY_DEFAULTS } from "./plan";
import { getWeapon } from "./sources";

// A solve that finds no plan in its time is tried again with four times as long (a busy machine,
// CI): slow then, but not a failure.
const SLOW = 300_000;

const start = (id: string) => freshState(getWeapon(id));

describe("following the story", () => {
  test(
    "a saved solution starts the next solve: a plan from the start, never a worse one",
    async () => {
      const req = {
        start: start("battle-wrench"),
        targetId: "smash-wrench",
        objective: "abs" as const,
        goal: { kind: "max" as const },
        maxChapter: 8,
        spBonus: 1,
        itemPool: "cheap" as const,
        route: ["battle-wrench", "true-battle-wrench", "drill-wrench", "smash-wrench"],
        progression: STORY_DEFAULTS,
        timeLimitSec: 20,
      };
      const first = await planPath(req);
      expect(first.status).toBe("ok");
      expect(first.solution).toBeDefined();
      // Saved values name items and spheres, not list positions.
      expect(Object.keys(first.solution!.values).some((k) => k.includes("|item:"))).toBe(true);
      const again = await planPath({ ...req, warmStart: first.solution, timeLimitSec: 5 });
      expect(again.status).toBe("ok");
      const solve = again.solves![0];
      expect(solve.stats?.start?.matched).toBeGreaterThan(0);
      // A start that is taken is the first plan, there before any search (0.07 s here); a start
      // HiGHS rejects leaves a cold solve, whose first plan takes seconds and which in a quarter of
      // the time doesn't reach the first solve's value. Both must hold, or a rejected start that a
      // lucky cold solve makes up for would pass (as it did while two recipes shared one saved name).
      expect(solve.stats?.firstSec).toBeLessThan(1);
      expect(solve.value!).toBeLessThanOrEqual(first.solves!.at(-1)!.value! + 1e-6);
      expect(again.simulation!.cost.abs).toBeLessThanOrEqual(first.simulation!.cost.abs);
    },
    SLOW,
  );
});
