import { describe, expect, test } from "vitest";
import { getWeapon } from "@/lib/planner/inputs/sources";
import type { Recipe } from "@/lib/planner/types";
import { freshState } from "@/lib/weapons/mechanics";
import { deriveBuild, problems } from "../../guide/derive";
import { stateToBuildStart } from "./from-stages";
import { levelsForItems, weightedCost } from "./levels";
import type { Guide } from "../../guide/types";

// A True Battle Wrench made the way Five-Star Armlet's Balanced plan made it in chapter 3: a Battle
// Wrench +1 given 2 Knight Boots for the build-up's Attack, then filled.
const wrench = (first: Recipe["stages"][number]): Recipe => ({
  acquire: { kind: "shop", shop: "Milane's Weapon Shop", price: 200, chapter: 1 },
  stages: [
    first,
    {
      weaponId: "true-battle-wrench",
      levelTo: 5,
      synths: [
        { kind: "item", name: "Sturdy Cloth", count: 9 },
        { kind: "item", name: "Scrap of Metal", count: 8 },
        { kind: "item", name: "Flour", count: 6 },
      ],
    },
  ],
});
const boots = wrench({
  weaponId: "battle-wrench",
  levelTo: 1,
  synths: [{ kind: "item", name: "Knight Boots", count: 2 }],
});
const guide = (recipe: Recipe, chapterId = "3"): Guide => ({
  id: "g-test",
  title: "Test",
  kind: "custom",
  // With the SP to take a side weapon (one per level of it), and Max's +1 SP a level, as the plan.
  build: stateToBuildStart({ ...freshState(getWeapon("thorn-armlet")), sp: 10 }, 1, {
    kind: "have",
  }),
  steps: [
    {
      id: "thorn-armlet+0",
      title: "Thorn Armlet",
      notes: "",
      chapterId,
      entries: [],
      build: { weaponId: "thorn-armlet", levelTo: 0, synths: [{ kind: "sphere", recipe }] },
    },
  ],
});
const sphereOf = (g: Guide) => {
  const s = g.steps[0].build!.synths[0];
  if (s.kind !== "sphere") throw new Error("no sphere");
  return s.recipe;
};

describe("levels instead of items on the way to a side weapon", () => {
  test("a side weapon's build-up met with Attack items is met with levels where that is cheaper", () => {
    const before = guide(boots);
    const after = levelsForItems(before);
    expect(sphereOf(after).stages[0]).toEqual({
      weaponId: "battle-wrench",
      levelTo: 3,
      synths: [],
    });
    // What the side weapon carries is untouched, and so is what it passes on.
    expect(sphereOf(after).stages[1]).toEqual(boots.stages[1]);
    const a = deriveBuild(before);
    const b = deriveBuild(after);
    expect(problems(b)).toBe(0);
    // At least as strong.
    const was = a.steps.get("thorn-armlet+0")!.stats;
    const now = b.steps.get("thorn-armlet+0")!.stats;
    for (const k of Object.keys(was) as (keyof typeof was)[])
      expect(now[k]).toBeGreaterThanOrEqual(was[k]);
    // 80 ABS more, 400 gilda less: less by the story's weights.
    expect(b.total.abs - a.total.abs).toBe(80);
    expect(a.total.gilda - b.total.gilda).toBe(400);
    expect(weightedCost(after, b)).toBeLessThan(weightedCost(before, a));
  });

  test("items that give more than Attack are kept: levels can't make up for them", () => {
    const logs = wrench({
      weaponId: "battle-wrench",
      levelTo: 3,
      synths: [
        { kind: "item", name: "Rolling Log", count: 2 },
        { kind: "item", name: "Sturdy Cloth", count: 3 },
      ],
    });
    const g = guide(logs);
    expect(levelsForItems(g)).toBe(g);
  });

  test("a side weapon made ahead of time is left alone", () => {
    const g = guide(boots);
    const synths = g.steps[0].build!.synths.map((s) => ({ ...s, prepared: true }));
    const prepared = { ...g, steps: [{ ...g.steps[0], build: { ...g.steps[0].build!, synths } }] };
    expect(levelsForItems(prepared)).toBe(prepared);
  });
});
