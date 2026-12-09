import { describe, expect, it } from "vitest";
import { STAT_KEYS } from "@/lib/schemas";
import { getWeapon } from "@/lib/planner/sources";
import { storyTotals } from "@/lib/planner/story";
import {
  buildGreedy,
  buildUpFloor,
  chapterFloor,
  dueChapters,
  sphereCap,
  type Rule,
} from "./greedy.ts";
import { routeNeeds } from "./needs.ts";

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

  it("raises rule A's floor from 10% in chapter 2 to 80% in chapter 6, rule B's along the route", () => {
    [0.1, 0.275, 0.45, 0.625, 0.8].forEach((f, i) => expect(chapterFloor(i + 2)).toBeCloseTo(f));
    expect([0, 7].map((i) => buildUpFloor(i, 8))).toEqual([0.1, 1]);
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
      expect(r.spent[c].abs).toBeLessThanOrEqual(r.level! * pay + 1e-6);
      gilda += r.spent[c].gilda;
      expect(gilda).toBeLessThanOrEqual(storyTotals.gilda[c]);
    }
    // Nothing before chapter 2, and no build-up before its kills.
    expect(Math.min(...r.steps.map((s) => s.chapter))).toBe(2);
    expect(r.steps.find((s) => s.weaponId === "cross-heinder")!.chapter).toBeGreaterThanOrEqual(6);
    expect(r.steps.find((s) => s.weaponId === "island-king")!.chapter).toBe(7);
  }, 300_000);
});

describe("greedy builder, the other rules", () => {
  it("spreads the build-ups without kills over the chapters before the next kills", () => {
    // Broad Sword to Ruler's Sword over chapters 2–5, by the stats each needs against the pay.
    expect(dueChapters(routeNeeds(ROUTE, []), 2)).toEqual([2, 3, 4, 5, 5, 6, 7, 7]);
  });

  it.each<Rule>(["D", "A-held", "A-final", "B"])(
    "rule %s builds a valid Island King plan by chapter 7, never spending more than a chapter pays",
    async (rule) => {
      const r = await buildGreedy({ route: ROUTE, wanted: WANTED, spBonus: 1 }, rule);
      expect(r.errors).toEqual([]);
      expect(r.finished).toBeLessThanOrEqual(7);
      for (let c = 2; c <= 7; c++) {
        const pay = c === 2 ? storyTotals.abs[2] : storyTotals.abs[c] - storyTotals.abs[c - 1];
        expect(r.spent[c].abs).toBeLessThanOrEqual(pay + 1e-6);
      }
    },
    300_000,
  );
});
