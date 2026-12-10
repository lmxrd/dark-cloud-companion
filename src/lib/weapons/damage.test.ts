import { describe, expect, it } from "vitest";
import enemiesJson from "@/gamedata/enemies.json";
import type { Enemies } from "@/lib/gamedata/types";
import { chapterEnemies, hitDamage, hitsToKill } from "./damage";

const enemy = (id: string) => (enemiesJson as unknown as Enemies).enemies.find((e) => e.id === id)!;
// A Drill Wrench at its maximum, as in the worked examples.
const drill = { at: 35, fl: 34, ch: 0, li: 0, cy: 0, sm: 34, ex: 0, be: 0, sc: 0 };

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
