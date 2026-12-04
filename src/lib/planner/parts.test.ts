import { describe, expect, test } from "vitest";
import { STAT_KEYS } from "@/lib/schemas";
import { freshState } from "@/lib/weapons/mechanics";
import { cutLayouts, planInParts } from "./parts";
import { storyOptions } from "./plan";
import { simulatePlan } from "./simulate";
import { getWeapon } from "./sources";

describe("cutLayouts", () => {
  const route = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`);

  test("a cut every two or three build-ups, from the start or one weapon in", () => {
    expect(cutLayouts(route(8))).toEqual([
      [2, 4, 6],
      [3, 6],
      [2, 5],
      [1, 3, 5],
    ]);
  });

  test("layouts that come out the same count once; a short route is not cut", () => {
    expect(cutLayouts(route(4))).toEqual([[2], [], [1]]);
    expect(cutLayouts(route(3))).toEqual([[]]);
    expect(cutLayouts(route(2))).toEqual([[]]);
  });
});

describe("planInParts", () => {
  const route = ["battle-wrench", "true-battle-wrench", "drill-wrench", "smash-wrench"];
  const req = {
    start: freshState(getWeapon("smash-wrench")),
    optimalStart: true,
    targetId: "smash-wrench",
    objective: "abs" as const,
    goal: { kind: "max" as const },
    maxChapter: 8,
    spBonus: 1,
    itemPool: "cheap" as const,
    abilities: ["poison" as const, "steal" as const],
    route,
    progression: storyOptions({ risingFloor: true }),
    timeLimitSec: 20,
  };

  test("the parts join into one valid plan that reaches the goal", async () => {
    const r = await planInParts(req, [2]);
    expect(r.status).toBe("ok");
    expect(r.simulation!.errors).toEqual([]);
    // One plan: its stages run along the route, each with its chapter, never going back.
    const stages = r.plan!.stages;
    expect([...new Set(stages.map((s) => s.weaponId))]).toEqual(route);
    expect(r.stageChapters).toHaveLength(stages.length);
    expect([...r.stageChapters!].sort((a, b) => a - b)).toEqual(r.stageChapters);
    // Simulated from the bought start weapon it is the same weapon, maxed, with the abilities.
    const start = freshState(getWeapon(route[0]));
    const sim = simulatePlan(start, r.plan!, { spBonus: 1 });
    expect(sim.errors).toEqual([]);
    const target = getWeapon("smash-wrench");
    expect(sim.state.weaponId).toBe("smash-wrench");
    for (const k of STAT_KEYS) expect(sim.state.stats[k], k).toBe(target.maxStats[k]);
    expect(sim.state.abilities).toEqual(expect.arrayContaining(["poison", "steal"]));
    expect(r.abilitiesMissing).toBeUndefined();
    // The start weapon's price is part of the cost, once.
    expect(r.acquire).toMatchObject({ kind: "shop", price: 200 });
    expect(r.simulation!.cost.gilda).toBe(sim.cost.gilda + 200);
  }, 240000);
});
