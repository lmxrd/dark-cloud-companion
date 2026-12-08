import { describe, expect, test } from "vitest";
import { STORY_RULES } from "../../src/lib/planner/plan.ts";
import { finalWeaponIds } from "../../src/lib/planner/graph.ts";
import { plansConfig } from "./plans.config.ts";
import { expandPlans, parsePlansConfig } from "./plans-config.ts";

const specs = expandPlans(parsePlansConfig(plansConfig));
const spec = (id: string) => specs.find((s) => s.id === id)!;

describe("the built-in plans' configuration", () => {
  test("a Balanced and a Gilda max plan for every final weapon", () => {
    for (const id of finalWeaponIds)
      for (const variant of ["balanced", "gilda-max"])
        expect(spec(`${id}/${variant}`), `${id}/${variant}`).toBeDefined();
    expect(specs).toHaveLength(2 * finalWeaponIds.length);
  });

  test("Balanced keeps the story's limits and the rising floor", () => {
    const p = spec("island-king/balanced").progression;
    expect(p.absGrindShare ?? p.grindShare).toBe(STORY_RULES.grindShare);
    expect(p.gildaGrindShare ?? p.grindShare).toBe(STORY_RULES.grindShare);
    expect(p.risingFloor).toBeDefined();
    expect(p.maxSpheresPerStage).toBe(3);
    expect(p.finishBy).toBe(7);
  });

  test("the club may start in any chapter and has no pinned route", () => {
    const club = spec("flamingo/balanced");
    expect(club.route).toBeUndefined();
    expect(club.progression.startBy).toBe(8);
    expect(club.progression.finishBy).toBe(5);
    expect(spec("island-king/balanced").progression.startBy).toBe(2);
  });

  test("Gilda max is outside the story: crystals and gems in chapter 8, any gilda", () => {
    for (const id of finalWeaponIds) {
      const s = spec(`${id}/gilda-max`);
      expect([s.flow, s.maxChapter, s.itemSets, s.anyGilda], id).toEqual([
        "story",
        8,
        ["crystals", "gems"],
        true,
      ]);
    }
  });

  test("Balanced uses the everyday items", () => {
    for (const id of finalWeaponIds)
      expect(spec(`${id}/balanced`).itemSets, id).toEqual(["everyday"]);
  });
});
