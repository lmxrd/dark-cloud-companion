import { describe, expect, test } from "vitest";
import { STORY_RULES, UNLIMITED_GRIND } from "../../src/lib/planner/plan.ts";
import { finalWeaponIds } from "../../src/lib/planner/graph.ts";
import { plansConfig } from "./plans.config.ts";
import { expandPlans, parsePlansConfig } from "./plans-config.ts";

const specs = expandPlans(parsePlansConfig(plansConfig));
const spec = (id: string) => specs.find((s) => s.id === id)!;

describe("the built-in plans' configuration", () => {
  test("three plans for every final weapon", () => {
    for (const id of finalWeaponIds)
      for (const variant of ["balanced", "earliest", "gilda-max"])
        expect(spec(`${id}/${variant}`), `${id}/${variant}`).toBeDefined();
    expect(specs).toHaveLength(3 * finalWeaponIds.length);
  });

  test("Earliest is on its weapon's Balanced route, with no limit on ABS or gilda", () => {
    for (const id of finalWeaponIds) {
      const balanced = spec(`${id}/balanced`);
      const earliest = spec(`${id}/earliest`);
      expect(earliest.route, id).toEqual(balanced.route);
      const p = earliest.progression;
      expect([p.absGrindShare, p.gildaGrindShare], id).toEqual([UNLIMITED_GRIND, UNLIMITED_GRIND]);
      // Every weapon at its maximum before the next build-up, as far as the next one holds it.
      expect([p.statFloor, p.floorWithinNext, p.risingFloor], id).toEqual([1, true, undefined]);
      // No cap on spheres in a step; each costs more instead.
      expect([p.maxSpheresPerStage, p.sphereCost], id).toEqual([0, 1500]);
      expect(p.finishBy, id).toBe(balanced.progression.finishBy);
    }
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
    for (const variant of ["balanced", "earliest"]) {
      const club = spec(`flamingo/${variant}`);
      expect(club.route).toBeUndefined();
      expect(club.progression.startBy).toBe(8);
      expect(club.progression.finishBy).toBe(5);
    }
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

  test("Balanced and Earliest use the everyday items", () => {
    for (const id of finalWeaponIds)
      for (const v of ["balanced", "earliest"])
        if (specs.some((s) => s.id === `${id}/${v}`))
          expect(spec(`${id}/${v}`).itemSets, `${id}/${v}`).toEqual(["everyday"]);
  });
});
