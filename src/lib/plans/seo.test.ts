import { describe, expect, test } from "vitest";
import { buildTarget, planVariant, weaponGuides } from "./builtin";
import { planSummary } from "./seo";
import { getWeapon } from "@/lib/planner/inputs/sources";

describe("planSummary", () => {
  test("every built-in plan with a variant has a summary from its start to its weapon", () => {
    for (const g of weaponGuides.filter((g) => planVariant(g.id))) {
      const s = planSummary(g);
      expect(s, g.id).toBeDefined();
      expect(s!.weapon).toBe(getWeapon(buildTarget(g)!).name);
      expect(s!.weapons[0]).toBe(s!.start);
      expect(s!.weapons.at(-1)).toBe(s!.weapon);
      expect(new Set(s!.weapons).size, g.id).toBe(s!.weapons.length);
      expect(s!.variant, g.id).toBe(planVariant(g.id));
      expect(s!.abs).toBeGreaterThanOrEqual(0);
    }
  });
});
