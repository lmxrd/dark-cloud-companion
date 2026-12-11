import { describe, expect, it } from "vitest";
import { buildUpRequirements, OPPOSITES } from "@/lib/game/weapons/mechanics";
import { STAT_KEYS, type AbilityId } from "@/lib/game/weapons/schemas";
import { getWeapon, weaponData } from "@/lib/planner/sources";
import { routeNeeds, statTotal } from "./needs";

const islandKing = [
  "long-sword",
  "broad-sword",
  "sax",
  "brave-ark",
  "rulers-sword",
  "cross-heinder",
  "sword-of-zeus",
  "island-king",
];

describe("what a route needs", () => {
  const needs = routeNeeds(islandKing, ["abs-up", "poison", "durable"]);
  const at = (id: string) => needs.weapons.find((w) => w.weaponId === id)!;

  it("holds a weapon from the chapter its build-up's kills are met, never before the one before", () => {
    expect(needs.weapons.map((w) => w.from)).toEqual([2, 2, 2, 2, 2, 6, 7, 7]);
  });

  it("asks each weapon for the next one's requirement, and the last for the target", () => {
    expect(at("sax").leaves).toEqual(buildUpRequirements(getWeapon("brave-ark")));
    expect(at("island-king").leaves).toEqual(getWeapon("island-king").maxStats);
    for (const w of needs.weapons)
      for (const k of STAT_KEYS) {
        expect(w.least[k]).toBe(Math.max(0, w.leaves[k] - w.arrives[k]));
        expect(w.room[k]).toBe(Math.max(0, w.max[k] - w.leaves[k]));
      }
    expect(needs.leastTotal).toBe(needs.weapons.reduce((n, w) => n + statTotal(w.least), 0));
  });

  it("knows the abilities the route brings, and where the others' spheres can go", () => {
    const by = (a: AbilityId) => needs.abilities.find((x) => x.ability === a)!;
    expect(by("abs-up").broughtBy).toBe("rulers-sword");
    expect(by("abs-up").sphereFrom).toBeUndefined();
    expect(by("durable").broughtBy).toBe("cross-heinder");
    expect(by("poison").sphereFrom).toBe("long-sword");
    expect(by("poison").carriers).toContainEqual(
      expect.objectContaining({ weaponId: "bone-rapier", chapter: 2 }),
    );
  });

  it("puts a sphere after the last route weapon that brings the opposite", () => {
    // Any weapon that brings an ability's opposite, and one that builds up into it.
    const w = weaponData.weapons.find(
      (x) =>
        x.abilities.some((a) => OPPOSITES[a]) &&
        weaponData.weapons.some((y) => y.buildsUpTo.includes(x.id)),
    )!;
    const before = weaponData.weapons.find((y) => y.buildsUpTo.includes(w.id))!;
    const opposite = OPPOSITES[w.abilities.find((a) => OPPOSITES[a])!]!;
    const r = routeNeeds([before.id, w.id], [opposite]).abilities[0];
    expect(r.cancelledBy).toEqual([w.id]);
    expect(r.sphereFrom).toBe(w.id);
  });
});
