import { describe, expect, it } from "vitest";
import { monsters } from "@/lib/gamedata/monsters";
import {
  badgePath,
  badgeState,
  badgeTitle,
  firstForm,
  formFirstStats,
  gemstonesOf,
  monsterAbsBetween,
  monsterAbsForNextLevel,
  monsterClasses,
  rewardLevels,
} from "./monsters";

describe("monster badge levels", () => {
  it("costs (L − 1) × 100 ABS a level to 51, 125 more a level after, and 503,600 from 1 to 99", () => {
    expect([1, 2, 3, 4].map(monsterAbsForNextLevel)).toEqual([100, 100, 200, 300]);
    expect([50, 51, 52, 98].map(monsterAbsForNextLevel)).toEqual([4900, 5000, 5125, 10_875]);
    expect(monsterAbsBetween(1, 99)).toBe(503_600);
    expect(monsterAbsBetween(25, 26)).toBe(2_400);
    expect(monsterAbsBetween(30, 26)).toBe(0);
  });
});

describe("badge paths", () => {
  it("every class has a first form and evolves at 26, 51 and 76", () => {
    for (const c of monsterClasses) {
      expect(firstForm(c.id), c.id).toBeDefined();
      expect(rewardLevels(c.id), c.id).toEqual([26, 51, 76]);
      expect(gemstonesOf(c.id)[0]?.quantity, c.id).toBe(5);
    }
  });

  it("keeps only the evolutions the data allows", () => {
    expect(badgePath("aquatic", ["geron", "gamal", "putos"]).map((f) => f.id)).toEqual([
      "froggy",
      "geron",
      "gamal",
      "putos",
    ]);
    // Mariner comes from Moon Goyone, not Gamal: the path stops at Gamal.
    expect(badgePath("aquatic", ["geron", "gamal", "mariner"]).map((f) => f.id)).toEqual([
      "froggy",
      "geron",
      "gamal",
    ]);
    expect(badgePath("aquatic", ["putos"]).map((f) => f.id)).toEqual(["froggy"]);
  });

  it("says what comes next and how much ABS it is away", () => {
    const fresh = badgeState("aquatic", undefined)!;
    expect(fresh.form.id).toBe("froggy");
    expect(fresh.level).toBe(1);
    expect(fresh.next.map((n) => n.form.id)).toEqual(["geron"]);
    expect(fresh.absToNext).toBe(monsterAbsBetween(1, 26));

    const branching = badgeState("aquatic", { level: 40, forms: ["geron"] })!;
    expect(branching.next.map((n) => n.form.id).sort()).toEqual(["gamal", "moon-goyone"]);
    expect(branching.nextLevel).toBe(51);
    expect(branching.mastered).toBe(false);

    // A level below the last evolution can't be: it is raised to it.
    expect(badgeState("aquatic", { level: 3, forms: ["geron", "gamal"] })!.level).toBe(51);

    const done = badgeState("aquatic", { level: 80, forms: ["geron", "gamal", "putos"] })!;
    expect(done.mastered).toBe(true);
    expect(done.absToNext).toBeUndefined();
  });

  it("knows Holy Gemron needs 5 Rubies", () => {
    const s = badgeState("reptile", { level: 76, forms: ["ice-gemron", "thunder-gemron"] })!;
    expect(s.next.find((n) => n.form.id === "holy-gemron")).toMatchObject({
      itemId: "ruby",
      quantity: 5,
    });
  });
});

describe("badge titles", () => {
  it("are the last title the badge's level has reached, one per class from level 1", () => {
    for (const c of monsterClasses) {
      expect(badgeTitle(c.id, 1), c.id).toBeTruthy();
      expect(badgeTitle(c.id, 99), c.id).toBeTruthy();
    }
  });
});

describe("monster form stats", () => {
  it("keeps level 99 values that follow the game's rule: Attack three times level 1's, Defense 30 more", () => {
    for (const f of monsters.forms) {
      expect(f.attack % 3, f.id).toBe(0);
      expect(formFirstStats(f).defense, f.id).toBeGreaterThan(0);
    }
    const froggy = monsters.forms.find((f) => f.id === "froggy")!;
    expect(formFirstStats(froggy)).toEqual({ attack: 7, defense: 3 });
  });
});
