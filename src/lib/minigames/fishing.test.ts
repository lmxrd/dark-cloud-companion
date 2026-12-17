import { describe, expect, test } from "vitest";
import { fishing } from "@/lib/gamedata/fishing";
import {
  fishWeight,
  heaviestFish,
  lengthRange,
  baitMatches,
  baitsForStat,
  bestPerSpot,
  biters,
  biteTimes,
  breedingOutcomes,
  fishOf,
  fishingGoals,
  goalsForFish,
  pairsFor,
  spotKey,
  spotOf,
  spots,
  youngStat,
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
  test("the match with the fewest other fish comes first", () => {
    const all = baitMatches("nonky");
    expect(all[0].biters[0]).toBe("nonky");
    expect(all[0].biters.length).toBe(Math.min(...all.map((m) => m.biters.length)));
    // At the Firbits' spots, Battan brings Nonky and Priscleen only (the game's bait table).
    const firbits = all.find(
      (m) =>
        m.spot.key === "fish-monster-swamp:Firbits' fishing spots" && m.tackle.includes("battan"),
    )!;
    expect(firbits.biters).toEqual(["nonky", "priscleen"]);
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
    expect(keys).toHaveLength(new Set(fishOf("nonky")!.habitats.map(spotKey)).size);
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

test("bite times: the hours a fish bites when not every hour, and its best hours", () => {
  // Baron Garayan: never at night, best in the day.
  expect(biteTimes(fishOf("baron-garayan")!)).toEqual({
    hours: [{ from: 6, to: 21 }],
    best: [{ from: 9, to: 17 }],
  });
  // Mardan Garayan: never in the day, best in the evening; its hours run overnight.
  expect(biteTimes(fishOf("mardan-garayan")!)).toEqual({
    hours: [{ from: 17, to: 9 }],
    best: [{ from: 17, to: 21 }],
  });
  // Hama Hama: day and night, apart.
  expect(biteTimes(fishOf("hama-hama")!).hours).toEqual([
    { from: 9, to: 17 },
    { from: 21, to: 6 },
  ]);
  // Gummy bites alike at any time.
  expect(biteTimes(fishOf("gummy")!)).toEqual({});
});

test("a young fish's stat: the higher parent's plus a seventh of the lower's, at most 100", () => {
  expect(youngStat(58, 39)).toBe(63);
  expect(youngStat(89, 43)).toBe(95);
  expect(youngStat(99, 99)).toBe(100);
});

test("the game's breeding table: one young species for each pair, same species breed true", () => {
  expect(breedingOutcomes("bobo", "den")).toEqual(["hama-hama"]);
  for (const f of fishing.fish) expect(breedingOutcomes(f.id, f.id)).toEqual([f.id]);
  const n = fishing.fish.length;
  expect(fishing.breeding).toHaveLength((n * (n + 1)) / 2);
});

test("a catch weighs its length times its grams per centimeter; Kaji is heaviest", () => {
  const kaji = fishing.fish.find((f) => f.id === "kaji")!;
  expect(fishWeight(kaji, 145)).toBe(8700);
  expect(lengthRange(kaji)).toEqual({ min: 40, median: 80, typicalMax: 145, max: 210 });
  expect(heaviestFish()[0].id).toBe("kaji");
  expect(heaviestFish()).toHaveLength(fishing.fish.length);
});
