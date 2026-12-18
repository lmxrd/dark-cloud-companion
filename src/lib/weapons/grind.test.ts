import { describe, expect, it } from "vitest";
import { grindData } from "@/lib/db/grind";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { bestFloors, floorOpen, scoreFloor, type GrindData, type GrindEnemy } from "./grind";
import { comboHits } from "./goals";
import type { Stats } from "./schemas";

const plain: Stats = { at: 0, du: 0, fl: 0, ch: 0, li: 0, cy: 0, sm: 0, ex: 0, be: 0, sc: 0 };
const enemy = (name: string, hp: number, abs: number, gilda = 0): GrindEnemy =>
  ({ name, hp, defense: 0, abs, gilda }) as GrindEnemy;
const floor = (id: string, chapter: number, enemies: [number, number][], closedAfter?: number) => ({
  id,
  title: id,
  dungeon: "D",
  chapter,
  ...(closedAfter ? { closedAfter } : {}),
  enemies: enemies.map(([enemy, count]) => ({ enemy, count })),
});

// Attack 10, a combo of 5 hits, 3 combos: an enemy of up to 150 HP is beaten.
const opts = { kind: "plain" as const, comboHits: 5, stats: { ...plain, at: 10 }, chapter: 2 };
const data: GrindData = {
  enemies: [enemy("weak", 20, 10, 50), enemy("tough", 1000, 10), enemy("slow", 140, 10, 1)],
  floors: [
    floor("easy", 1, [[0, 4]]),
    floor("mixed", 1, [
      [0, 4],
      [1, 4],
    ]),
    floor("slow", 2, [[2, 4]]),
    floor("later", 3, [[0, 9]]),
    floor("closed", 1, [[0, 9]], 1),
  ],
};

describe("Where to grind", () => {
  it("counts the enemies the weapon beats within the combos, and their share of the reward", () => {
    const s = scoreFloor(data, data.floors[1]!, opts);
    expect(s.kept).toBe(40);
    expect(s.total).toBe(80);
    expect(s.beatenShare).toBe(0.5);
    // Each weak enemy takes 2 hits: a combo.
    expect(s.perCombo).toBe(40 / 4);
    expect(s.combos).toBe(1);
    expect(s.score).toBe(10 * 0.5);
  });

  it("ranks a floor whose enemies all fall quickly first, one that needs another weapon lower", () => {
    expect(bestFloors(data, opts).map((s) => s.floor.id)).toEqual(["easy", "mixed", "slow"]);
  });

  it("leaves out floors not open yet or closed by then", () => {
    expect(floorOpen(data.floors[3]!, 2)).toBe(false);
    expect(floorOpen(data.floors[4]!, 2)).toBe(false);
    expect(floorOpen(data.floors[4]!, 1)).toBe(true);
  });

  it("ranks by gilda when asked", () => {
    const [best] = bestFloors(data, { ...opts, reward: "gilda" });
    expect(best?.floor.id).toBe("easy");
    expect(best?.kept).toBe(200);
  });

  it("allows fewer combos", () => {
    // One combo: 50 HP at most, so the slow enemies are no longer beaten.
    expect(bestFloors(data, { ...opts, combos: 1 }).map((s) => s.floor.id)).toEqual([
      "easy",
      "mixed",
    ]);
  });

  it("finds open floors of the game for a starting weapon", () => {
    const game = grindData();
    expect(game.floors.length).toBeGreaterThan(50);
    const w = getWeapon("battle-wrench");
    const best = bestFloors(game, {
      kind: "effectivenessWrench",
      comboHits: comboHits("battle-wrench"),
      stats: w.baseStats,
      chapter: 1,
    });
    expect(best.length).toBeGreaterThan(0);
    for (const s of best) {
      expect(s.floor.chapter).toBe(1);
      expect(s.kept).toBeGreaterThan(0);
    }
  });
});
