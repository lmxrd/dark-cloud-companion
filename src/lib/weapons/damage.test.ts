import { describe, expect, it } from "vitest";
import enemiesJson from "@/gamedata/enemies.json";
import type { Enemies } from "@/lib/gamedata/types";
import { weapons } from "@/lib/gamedata/weapons";
import {
  attackForFirstFloor,
  attackForHits,
  beyondCombos,
  chapterEnemies,
  firstFloor,
  floorEnemies,
  hitDamage,
  hitsToKill,
  medianHits,
} from "./damage";
import { GOAL_COMBOS, comboHits, firstFloorGoal } from "./goals";

const enemy = (id: string) => (enemiesJson as unknown as Enemies).enemies.find((e) => e.id === id)!;
// A Drill Wrench at its maximum, as in the worked examples.
const drill = { at: 35, du: 0, fl: 34, ch: 0, li: 0, cy: 0, sm: 34, ex: 0, be: 0, sc: 0 };

describe("damage", () => {
  it("matches DragonBlood87's worked examples", () => {
    // Vanguard: 5 Defense, wrenches 50%, Flame and Smash 125%: 15 × 1.1333 = 17.
    expect(hitDamage("drill-wrench", drill, enemy("vanguard"))).toBeCloseTo(17, 0);
    // King Mimic: 7 Defense, wrenches 100%, Flame 150%, Smash 250%: 28 × 1.5333 ≈ 43.
    expect(hitDamage("drill-wrench", drill, enemy("king-mimic"))).toBeCloseTo(42.93, 1);
  });

  it("counts fewer hits for a stronger weapon, and the floors' enemies only", () => {
    expect(chapterEnemies(1).length).toBeGreaterThan(5);
    expect(chapterEnemies(1).some(({ enemy }) => enemy.type === "boss")).toBe(false);
    const weak = hitsToKill("drill-wrench", { ...drill, fl: 0, sm: 0 }, 1);
    expect(hitsToKill("drill-wrench", drill, 1)).toBeLessThan(weak);
  });
});

describe("beyond three combos", () => {
  it("counts the enemies a weak weapon cannot finish in three combos, and none for a strong one", () => {
    const weak = { at: 20, du: 0, fl: 0, ch: 0, li: 0, cy: 0, sm: 0, ex: 0, be: 0, sc: 0 };
    expect(beyondCombos("true-battle-wrench", { ...weak, at: 10 }, 3)).toBeGreaterThan(0.5);
    expect(beyondCombos("true-battle-wrench", { ...weak, at: 200 }, 3)).toBe(0);
  });

  it("finds the least Attack for an average number of hits", () => {
    const plain = { at: 0, du: 0, fl: 0, ch: 0, li: 0, cy: 0, sm: 0, ex: 0, be: 0, sc: 0 };
    const at = attackForHits("drill-wrench", 3, 15);
    expect(hitsToKill("drill-wrench", { ...plain, at }, 3)).toBeLessThanOrEqual(15);
    expect(hitsToKill("drill-wrench", { ...plain, at: at - 1 }, 3)).toBeGreaterThan(15);
  });
});

describe("the first floor of a chapter", () => {
  it("is its first dungeon floor with enemies", () => {
    expect(firstFloor(3)).toBe("headlong-dash");
    expect(floorEnemies("headlong-dash").length).toBeGreaterThan(0);
  });

  it("takes the middle enemy's hits, each enemy as often as it is there", () => {
    const met = floorEnemies(firstFloor(3)!);
    const plain = { at: 40, du: 0, fl: 0, ch: 0, li: 0, cy: 0, sm: 0, ex: 0, be: 0, sc: 0 };
    const hits = medianHits("battle-wrench", plain, met);
    const n = met.reduce((m, x) => m + x.count, 0);
    const within = (h: number) =>
      met
        .filter(({ enemy }) => {
          const d = hitDamage("battle-wrench", plain, enemy);
          return d > 0 && Math.ceil(Number(enemy.hp) / d) <= h;
        })
        .reduce((m, x) => m + x.count, 0);
    expect(within(hits) * 2).toBeGreaterThanOrEqual(n);
    expect(within(hits - 1) * 2).toBeLessThan(n);
  });

  it("asks no more Attack than the whole chapter does, and more for fewer hits", () => {
    for (const c of [3, 4, 5, 6, 7]) {
      const floor = attackForFirstFloor("battle-wrench", c, 12);
      expect(floor).toBeGreaterThan(0);
      expect(floor).toBeLessThanOrEqual(attackForHits("battle-wrench", c, 12));
      expect(attackForFirstFloor("battle-wrench", c, 6)).toBeGreaterThanOrEqual(floor);
    }
  });

  it("gives the planner the goals the bestiary does, from the exported table", () => {
    for (const w of weapons.weapons)
      for (const c of [2, 3, 4, 5, 6, 7, 8])
        expect(firstFloorGoal(w.id, c), `${w.id} in chapter ${c}`).toBe(
          attackForFirstFloor(w.id, c, GOAL_COMBOS * comboHits(w.id)),
        );
  });
});
