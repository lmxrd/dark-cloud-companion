import { describe, expect, it } from "vitest";
import { getWeapon } from "../inputs/sources";
import { attackGoal, milestones } from "./schedule";

const GRADE_ZERO = [
  "battle-wrench",
  "true-battle-wrench",
  "drill-wrench",
  "smash-wrench",
  "stinger-wrench",
  "poison-wrench",
  "sigma-breaker",
  "grade-zero",
];
const ISLAND_KING = [
  "long-sword",
  "broad-sword",
  "sax",
  "brave-ark",
  "rulers-sword",
  "cross-heinder",
  "sword-of-zeus",
  "island-king",
];

describe("milestones", () => {
  it("asks only what the next chapter's first floor calls for", () => {
    // Chapter 3 opens on Headlong Dash, which the Battle Wrench manages; the Smash Wrench by the
    // end of chapter 3, for chapter 4's first floor.
    const marks = milestones(GRADE_ZERO, 0, 2, 7);
    expect(GRADE_ZERO[marks[2]]).toBe("battle-wrench");
    expect(GRADE_ZERO[marks[3]]).toBe("smash-wrench");
  });

  it("names, for each chapter, the first weapon good enough for the next one", () => {
    const marks = milestones(ISLAND_KING, 0, 2, 7);
    for (let c = 2; c < 7; c++) {
      const id = ISLAND_KING[marks[c]];
      expect(getWeapon(id).maxStats.at).toBeGreaterThanOrEqual(attackGoal(id, c + 1));
      if (marks[c] > 0) {
        const before = ISLAND_KING[marks[c] - 1];
        expect(getWeapon(before).maxStats.at).toBeLessThan(attackGoal(before, c + 1));
      }
      if (c > 2) expect(marks[c]).toBeGreaterThanOrEqual(marks[c - 1]);
    }
  });

  it("takes the furthest weapon there is when none is good enough", () => {
    // Flamingo's way: the club falls short of chapter 5's first floor from chapter 4 on.
    const marks = milestones(["turkey", "flamingo"], 0, 2, 7);
    expect(marks.slice(4)).toEqual([1, 1, 1]);
  });

  it("has none for a plan that starts in its last chapter", () => {
    expect(milestones(ISLAND_KING, 6, 7, 7)).toEqual([]);
  });

  it("never goes back before the weapon held at the start", () => {
    const marks = milestones(GRADE_ZERO, 4, 4, 7);
    expect(marks.slice(4).every((i) => i >= 4)).toBe(true);
  });
});
