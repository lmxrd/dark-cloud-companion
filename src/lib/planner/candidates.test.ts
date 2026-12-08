import { describe, expect, test } from "vitest";
import { ITEM_SETS, itemCandidates } from "./candidates";
import { itemAvailability, synthSources } from "./sources";

describe("buyable vs found-only items", () => {
  test("classification: shop items are buyable, drops and invention results are found-only", () => {
    expect(itemAvailability("Gunpowder")).toMatchObject({ kind: "buyable", price: 20 });
    expect(itemAvailability("Hunter Crystal").kind).toBe("buyable");
    expect(itemAvailability("Dark Coin").kind).toBe("buyable");
    expect(itemAvailability("Moon Stone")).toEqual({ kind: "found" });
    expect(itemAvailability("Missile Pod Arm")).toEqual({ kind: "found" });
    expect(itemAvailability("Level Up Powder")).toEqual({ kind: "found" });
  });

  test("every synth item is classified, and both groups are non-empty", () => {
    const kinds = synthSources.map((s) => itemAvailability(s.name).kind);
    expect(kinds.filter((k) => k === "buyable").length).toBeGreaterThan(60);
    expect(kinds.filter((k) => k === "found").length).toBeGreaterThan(20);
    // The planner's price field agrees with the classification.
    for (const s of synthSources)
      expect(s.price !== undefined).toBe(itemAvailability(s.name).kind === "buyable");
  });
});

test("a later item never knocks out an earlier one (story plans use items by chapter)", () => {
  // Power Crystal (Attack, chapter 3) and the gems (chapter 8, Attack among their stats) would
  // dominate nothing earlier: the earlier crystals all stay.
  const all = itemCandidates({ maxChapter: 8, sets: ITEM_SETS }).map((i) => i.name);
  for (const name of ["Flame Crystal", "Chill Crystal", "Power Crystal"])
    expect(all).toContain(name);
});
