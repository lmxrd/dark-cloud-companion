import { describe, expect, it } from "vitest";
import { STAT_KEYS } from "@/lib/schemas";
import { getWeapon } from "@/lib/planner/sources";
import { storyTotals } from "@/lib/planner/story";
import { buildGreedy, sphereCap } from "./greedy.ts";

const ROUTE = [
  "long-sword",
  "broad-sword",
  "sax",
  "brave-ark",
  "rulers-sword",
  "cross-heinder",
  "sword-of-zeus",
  "island-king",
];
const WANTED = [
  "poison",
  "stop",
  "abs-up",
  "steal",
  "wealth",
  "dark",
  "durable",
  "absorb",
] as const;

describe("greedy builder, rule C", () => {
  it("caps spheres per step by chapter", () => {
    expect([2, 3, 4, 5, 6, 7].map(sphereCap)).toEqual([1, 2, 3, 3, 4, 5]);
  });

  it("builds a valid Island King plan by chapter 7, within every chapter's share", async () => {
    const r = await buildGreedy({ route: ROUTE, wanted: WANTED, spBonus: 1 });
    expect(r.errors).toEqual([]);
    expect(r.finished).toBeLessThanOrEqual(7);
    const goal = getWeapon("island-king").maxStats;
    for (const k of STAT_KEYS) expect(r.state.stats[k]).toBe(goal[k]);
    expect([...r.state.abilities].sort()).toEqual([...WANTED].sort());
    let gilda = 0;
    for (let c = 2; c <= 7; c++) {
      const pay = c === 2 ? storyTotals.abs[2] : storyTotals.abs[c] - storyTotals.abs[c - 1];
      expect(r.spent[c].abs).toBeLessThanOrEqual(r.share * pay + 1e-6);
      gilda += r.spent[c].gilda;
      expect(gilda).toBeLessThanOrEqual(storyTotals.gilda[c]);
    }
    // Nothing before chapter 2, and no build-up before its kills.
    expect(Math.min(...r.steps.map((s) => s.chapter))).toBe(2);
    expect(r.steps.find((s) => s.weaponId === "cross-heinder")!.chapter).toBeGreaterThanOrEqual(6);
    expect(r.steps.find((s) => s.weaponId === "island-king")!.chapter).toBe(7);
  }, 300_000);
});
