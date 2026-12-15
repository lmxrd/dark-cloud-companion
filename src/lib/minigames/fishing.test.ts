import { describe, expect, test } from "vitest";
import {
  baitMatches,
  baitsForStat,
  bestPerSpot,
  biters,
  breedingOutcomes,
  fishingGoals,
  goalsForFish,
  pairsFor,
  spotOf,
  spots,
} from "./fishing";

describe("spots", () => {
  test("a spot holds every fish living there, with its chapter", () => {
    const lake = spotOf("palm-brinks:Lake")!;
    expect(lake.chapter).toBe(1);
    expect(lake.fish.map((f) => f.fishId).sort()).toEqual(
      ["baku-baku", "gummy", "nonky", "piccoly", "tarton"].sort(),
    );
    expect(spotOf("heim-rada:Hot springs")!.chapter).toBe(5);
    expect(spots.every((s, i) => i === 0 || spots[i - 1].chapter <= s.chapter)).toBe(true);
  });

  test("a fish that bites whatever the bait bites on any of them where it lives", () => {
    const lake = spotOf("palm-brinks:Lake")!;
    // Battan: Nonky and Tarton like it; Gummy bites anyway.
    expect(biters(lake, "battan").sort()).toEqual(["gummy", "nonky", "tarton"]);
    // The Frog Lure: only Baku Baku likes it.
    expect(biters(lake, "frog-lure").sort()).toEqual(["baku-baku", "gummy"]);
  });
});

describe("bait matcher", () => {
  test("Nonky: the Firbits' spots with a bait nothing else there takes come first", () => {
    const [best] = baitMatches("nonky");
    expect(best.spot.key).toBe("fish-monster-swamp:Firbits' fishing spots");
    expect(best.biters).toEqual(["nonky"]);
    expect(best.tackle.sort()).toEqual(["battan", "minon", "prickly"]);
  });

  test("the wanted fish is first among the biters, and later chapters can be left out", () => {
    for (const m of baitMatches("tarton")) expect(m.biters[0]).toBe("tarton");
    expect(baitMatches("nonky", 1).map((m) => m.spot.key)).toEqual(
      expect.arrayContaining(["palm-brinks:Lake"]),
    );
    expect(baitMatches("nonky", 1).every((m) => m.spot.chapter <= 1)).toBe(true);
  });

  test("one match per spot", () => {
    const keys = bestPerSpot("nonky").map((m) => m.spot.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(3);
  });
});

describe("breeding", () => {
  test("either order gives the same outcomes", () => {
    expect(breedingOutcomes("baku-baku", "niler")).toEqual(["nonky"]);
    expect(breedingOutcomes("niler", "baku-baku")).toEqual(["nonky"]);
    expect(pairsFor("nonky")).toContainEqual(["baku-baku", "niler"]);
  });
});

describe("racing", () => {
  test("baits for a stat, with what else they change", () => {
    const stamina = baitsForStat("stamina");
    expect(stamina.map((b) => b.itemId).sort()).toEqual(["evy", "potato-cake"]);
    expect(stamina.find((b) => b.itemId === "potato-cake")!.also).toEqual([
      expect.objectContaining({ stat: "weight", change: "lower" }),
    ]);
  });
});

describe("goals", () => {
  test("every fishing medal, Fabio's Nonky, the Baron Garayan trophy and the first wins", () => {
    expect(fishingGoals.filter((g) => g.kind === "medal")).toHaveLength(23);
    expect(fishingGoals).toContainEqual(
      expect.objectContaining({
        kind: "recruit",
        npcId: "fabio",
        fishId: "nonky",
        centimeters: 60,
      }),
    );
    expect(goalsForFish("baron-garayan").map((g) => g.kind)).toContain("trophy");
    expect(fishingGoals.filter((g) => g.kind === "first-win").length).toBeGreaterThan(0);
  });
});
