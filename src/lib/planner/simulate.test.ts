import { describe, expect, test } from "vitest";
import { freshState } from "@/lib/weapons/mechanics";
import { getWeapon } from "./inputs/sources";
import { simulatePlan, simulateRecipe } from "./simulate";
import type { Recipe } from "./types";

// FAQ 7.1: buy Battle Wrench, level to +3, upgrade to True Battle Wrench, level to +5.
const tbw: Recipe = {
  acquire: { kind: "shop", shop: "Milane's Weapon Shop", price: 200, chapter: 1 },
  stages: [
    { weaponId: "battle-wrench", levelTo: 3, synths: [] },
    { weaponId: "true-battle-wrench", levelTo: 5, synths: [] },
  ],
};

describe("simulator", () => {
  test("FAQ 7.1 True Battle Wrench +5: 368 ABS, 33 SP with a support character", () => {
    const r = simulateRecipe(tbw, { spBonus: 1 });
    expect(r.errors).toEqual([]);
    expect(r.cost.abs).toBe(368);
    expect(r.state.weaponId).toBe("true-battle-wrench");
    expect(r.state.level).toBe(5);
    expect(r.state.sp).toBe(33);
  });

  test("a stage on the same weapon continues it: split levelling costs the same as one stage", () => {
    const split: Recipe = {
      ...tbw,
      stages: [
        { weaponId: "battle-wrench", levelTo: 2, synths: [] },
        { weaponId: "battle-wrench", levelTo: 3, synths: [] },
        { weaponId: "true-battle-wrench", levelTo: 5, synths: [] },
      ],
    };
    const r = simulateRecipe(split, { spBonus: 1 });
    expect(r.errors).toEqual([]);
    expect(r.cost.abs).toBe(368);
    expect(r.state.sp).toBe(33);
  });

  test("without the support bonus SP is 25", () => {
    expect(simulateRecipe(tbw, { spBonus: 0 }).state.sp).toBe(25);
  });

  test("reports unmet build-up requirements", () => {
    const start = freshState(getWeapon("battle-wrench"));
    const r = simulatePlan(start, {
      stages: [
        { weaponId: "battle-wrench", levelTo: 0, synths: [] },
        { weaponId: "drill-wrench", levelTo: 0, synths: [] },
      ],
    });
    expect(r.errors.join()).toMatch(/stats too low/);
  });

  test("reports synths without enough SP", () => {
    const start = freshState(getWeapon("battle-wrench")); // 1 SP
    const r = simulatePlan(start, {
      stages: [
        {
          weaponId: "battle-wrench",
          levelTo: 0,
          synths: [{ kind: "item", name: "Gunpowder", count: 5 }],
        },
      ],
    });
    expect(r.errors.join()).toMatch(/SP/);
  });

  test("a TBW +5 sphere filled with items synths onto a main weapon", () => {
    const sphere: Recipe = {
      ...tbw,
      stages: [
        tbw.stages[0],
        {
          weaponId: "true-battle-wrench",
          levelTo: 5,
          synths: [{ kind: "item", name: "Gunpowder", count: 8 }],
        },
      ],
    };
    const start = freshState(getWeapon("battle-wrench"));
    const r = simulatePlan(start, {
      stages: [
        { weaponId: "battle-wrench", levelTo: 7, synths: [{ kind: "sphere", recipe: sphere }] },
      ],
    });
    expect(r.errors).toEqual([]);
    // 8 Gunpowder = +16 Fl on the TBW (capped at 19), then 60% of it moves to the main weapon.
    expect(r.state.stats.fl).toBeGreaterThan(start.stats.fl + 5);
    expect(r.cost.abs).toBe(368 + 32 + 32 + 48 + 64 + 80 + 96 + 112);
  });
});

describe("support allies", () => {
  test("+1 SP per level only for weapon types an ally boosts (not armbands: Lin is temporary)", async () => {
    const { allyBonus, supportAllyByType } = await import("./inputs/sources");
    expect(supportAllyByType.get("sword")?.name).toBe("Milane");
    expect(supportAllyByType.get("wrench")?.name).toBe("Cedric");
    expect(supportAllyByType.get("gun")?.name).toBe("Gerald");
    expect(allyBonus(getWeapon("moon-armlet"), 1)).toBe(0);
    expect(allyBonus(getWeapon("bone-rapier"), 1)).toBe(1);
    expect(allyBonus(getWeapon("bone-rapier"), 0)).toBe(0);
    const armlet = simulateRecipe(
      { acquire: { kind: "have" }, stages: [{ weaponId: "moon-armlet", levelTo: 5, synths: [] }] },
      { spBonus: 1 },
    );
    const without = simulateRecipe(
      { acquire: { kind: "have" }, stages: [{ weaponId: "moon-armlet", levelTo: 5, synths: [] }] },
      { spBonus: 0 },
    );
    expect(armlet.state.sp).toBe(without.state.sp);
  });
});
