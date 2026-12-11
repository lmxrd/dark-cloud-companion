import { describe, expect, test } from "vitest";
import { itemCandidates } from "./candidates";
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
  const all = itemCandidates({ maxChapter: 8, sets: ["everyday", "crystals", "gems"] }).map(
    (i) => i.name,
  );
  for (const name of ["Flame Crystal", "Chill Crystal", "Power Crystal"])
    expect(all).toContain(name);
});

test("every item sold: of them the best by each chapter, the everyday items' betters among them", () => {
  const early = itemCandidates({ maxChapter: 3, sets: ["all"] }).map((i) => i.name);
  const late = itemCandidates({ maxChapter: 8, sets: ["all"] }).map((i) => i.name);
  // Bought items only, no coins (they are chosen for the abilities).
  for (const name of late) expect(synthSources.find((s) => s.name === name)?.price).toBeDefined();
  expect(late.some((n) => n.endsWith("Crystal"))).toBe(true);
  // Clothing doesn't stack: Power Crystal for Attack, not its twin Knight Boots.
  expect(early).toContain("Power Crystal");
  expect(late).not.toContain("Knight Boots");
  expect(early.length).toBeGreaterThan(0);
  expect(late.length).toBeGreaterThanOrEqual(early.length);
  expect(late).toEqual(expect.arrayContaining(early));
});
