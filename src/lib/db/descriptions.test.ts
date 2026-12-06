import { describe, expect, test } from "vitest";
import { core, enemies, items, misc, shops, weapons } from "./data";
import { floors } from "./data";
import {
  dungeonDescription,
  enemyDescription,
  floorDescription,
  itemDescription,
  personDescription,
  shopDescription,
  weaponDescription,
} from "./descriptions";

const kinds = {
  weapons: weapons.weapons.map(weaponDescription),
  items: items.items.map(itemDescription),
  enemies: enemies.map(enemyDescription),
  floors: floors.map(floorDescription),
  dungeons: core.dungeons.map(dungeonDescription),
  people: misc.npcs.map(personDescription),
  shops: shops.shops.map(shopDescription),
};

describe("descriptions of single things", () => {
  test.each(Object.entries(kinds))("%s: each names the game and says something", (_, list) => {
    for (const d of list) {
      expect(d).toContain("Dark Cloud 2 (Dark Chronicle)");
      expect(d).not.toMatch(/undefined|\{\w+\}/);
    }
  });

  // Only things of the same name (a boss's forms) may read alike.
  test("weapons, enemies and floors read differently from one another", () => {
    const named = [
      [weapons.weapons.map((w) => w.name), kinds.weapons],
      [enemies.map((e) => e.name), kinds.enemies],
      [floors.map((f) => f.title), kinds.floors],
    ] as const;
    for (const [names, list] of named) {
      const by = new Map<string, Set<string>>();
      list.forEach((d, i) => by.set(d, (by.get(d) ?? new Set()).add(names[i])));
      expect([...by.values()].filter((n) => n.size > 1)).toEqual([]);
    }
  });
});
