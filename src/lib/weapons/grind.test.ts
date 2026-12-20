import { describe, expect, it } from "vitest";
import { grindData } from "@/lib/db/grind";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { bestFloors, floorOpen, scoreFloor, type GrindData, type GrindEnemy } from "./grind";
import { comboHits, hasCombo } from "./goals";
import type { Stats } from "./schemas";

const plain: Stats = { at: 0, du: 0, fl: 0, ch: 0, li: 0, cy: 0, sm: 0, ex: 0, be: 0, sc: 0 };
const enemy = (name: string, hp: number, abs: number, gilda = 0): GrindEnemy =>
  ({ name, hp, defense: 0, abs, gilda }) as GrindEnemy;
const floor = (
  id: string,
  chapter: number,
  enemies: [number, number][],
  closedAfter?: number,
  position = 1,
  medalSeconds: number | undefined = 60,
) => ({
  id,
  title: id,
  dungeon: "D",
  chapter,
  position,
  ...(medalSeconds ? { medalSeconds } : {}),
  ...(closedAfter ? { closedAfter: { chapter: closedAfter, position: 5 } } : {}),
  enemies: enemies.map(([enemy, count]) => ({ enemy, count })),
});

// Attack 10, a combo of 5 hits, 3 combos: an enemy of up to 150 HP is beaten. A floor's medal
// time is a minute unless given; a hit takes 7.5 seconds here, so the four weak enemies' 8 hits
// take another minute.
const opts = {
  kind: "plain" as const,
  comboHits: 5,
  stats: { ...plain, at: 10 },
  chapter: 2,
  secondsPerHit: 7.5,
};
const data: GrindData = {
  enemies: [enemy("weak", 20, 10, 50), enemy("tough", 1000, 10), enemy("slow", 140, 10, 1)],
  floors: [
    floor("easy", 1, [[0, 4]]),
    floor("mixed", 1, [
      [0, 4],
      [1, 4],
    ]),
    floor("slow", 2, [[2, 4]], undefined, 1, 120),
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
    // A visit of two minutes: the medal's minute and the 8 hits on the weak enemies, 2 each (a
    // combo); the tough ones aren't fought.
    expect(s.hitSeconds).toBe(60);
    expect(s.minutes).toBe(2);
    expect(s.perMinute).toBe(40 / 2);
    expect(s.combos).toBe(1);
    expect(s.score).toBe(20 * 0.5);
    expect(s.enemies.find((e) => e.beaten)).toMatchObject({ hits: 2, combos: 1 });
  });

  it("ranks by the reward a minute, a floor that needs another weapon lower", () => {
    expect(bestFloors(data, opts).map((s) => s.floor.id)).toEqual(["easy", "mixed", "slow"]);
  });

  it("gives a long visit worth as much a minute the same score, and leaves out floors with no medal time", () => {
    const long = floor("long", 1, [[0, 8]], undefined, 1, 120);
    const quick = scoreFloor(data, data.floors[0]!, opts);
    expect(scoreFloor(data, long, opts).score).toBe(quick.score);
    const untimed = floor("untimed", 1, [[0, 9]], undefined, 1, 0);
    expect(scoreFloor(data, untimed, opts).score).toBe(0);
    expect(bestFloors({ ...data, floors: [untimed] }, opts)).toEqual([]);
  });

  it("leaves out floors not open yet or closed by then", () => {
    expect(floorOpen(data.floors[3]!, 2)).toBe(false);
    expect(floorOpen(data.floors[4]!, 2)).toBe(false);
    expect(floorOpen(data.floors[4]!, 1)).toBe(true);
  });

  it("leaves out the chapter's floors past the one reached, and those closed before it", () => {
    const later = floor("later-in-2", 2, [[0, 1]], undefined, 8);
    const closing = floor("closing-in-2", 2, [[0, 1]], 2, 3);
    expect(floorOpen(later, 2)).toBe(true);
    expect(floorOpen(later, 2, 4)).toBe(false);
    expect(floorOpen(later, 2, 8)).toBe(true);
    // Closed after the section at play order 5 of chapter 2.
    expect(floorOpen(closing, 2)).toBe(true);
    expect(floorOpen(closing, 2, 5)).toBe(true);
    expect(floorOpen(closing, 2, 6)).toBe(false);
    expect(floorOpen(closing, 3)).toBe(false);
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

  it("knows guns and armbands have no combo", () => {
    expect(hasCombo("battle-wrench")).toBe(true);
    expect(hasCombo("classic-gun")).toBe(false);
    expect(hasCombo("magic-brassard")).toBe(false);
  });

  it("scores a weapon without combos per hit", () => {
    // 15 hits allowed, one at a time: the same reach as 3 combos of 5, counted in hits.
    const perHit = { ...opts, comboHits: 1, combos: 15 };
    expect(bestFloors(data, perHit).map((s) => s.floor.id)).toEqual(
      bestFloors(data, opts).map((s) => s.floor.id),
    );
    // The slow enemy (140 HP at 10 a hit) takes 14 hits, within 15 but not within 13.
    const slow = scoreFloor(data, data.floors[2]!, perHit);
    expect(slow.enemies[0]).toMatchObject({ hits: 14, combos: 14, beaten: true });
    expect(scoreFloor(data, data.floors[2]!, { ...perHit, combos: 13 }).enemies[0]!.beaten).toBe(
      false,
    );
  });

  it("counts the time tough enemies take", () => {
    // Four weak enemies (2 hits each) or one slow one (14 hits) for the same 10 ABS each: a minute
    // of medal time, then 15 or 105 seconds of hits for each.
    const weak = floor("weak", 1, [[0, 1]]);
    const slow = floor("slow", 1, [[2, 1]]);
    expect(scoreFloor(data, weak, opts).minutes).toBe(75 / 60);
    expect(scoreFloor(data, slow, opts).minutes).toBe(165 / 60);
    expect(bestFloors({ ...data, floors: [slow, weak] }, opts).map((s) => s.floor.id)).toEqual([
      "weak",
      "slow",
    ]);
  });
});
