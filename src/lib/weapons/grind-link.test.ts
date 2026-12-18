import { describe, expect, it } from "vitest";
import { sectionsOf } from "@/lib/gamedata/checklist/data";
import { floorReached } from "@/lib/guide/view/moment";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { grindHref, parseStats } from "./grind-link";

describe("Where to grind's address", () => {
  const w = getWeapon("battle-wrench");

  it("carries a weapon's stats there and back", () => {
    const stats = { ...w.baseStats, at: 20, fl: 12 };
    const url = new URL(grindHref("battle-wrench", stats, "headlong-dash"), "https://x");
    expect(url.pathname).toBe("/tools/grind");
    expect(url.searchParams.get("w")).toBe("battle-wrench");
    expect(url.searchParams.get("floor")).toBe("headlong-dash");
    expect(parseStats(url.searchParams.get("s")!, w.maxStats)).toEqual(stats);
  });

  it("keeps stats within the weapon's maximum and refuses what doesn't read", () => {
    const s = new URL(
      grindHref("battle-wrench", { ...w.baseStats, at: 999 }),
      "https://x",
    ).searchParams.get("s")!;
    expect(parseStats(s, w.maxStats)?.at).toBe(w.maxStats.at);
    expect(parseStats("", w.maxStats)).toBeUndefined();
    expect(parseStats("1.2.3", w.maxStats)).toBeUndefined();
    expect(parseStats(s.replace(/^\d+/, "x"), w.maxStats)).toBeUndefined();
  });
});

describe("the floor reached at a step", () => {
  const floorsOf = (chapter: string) => sectionsOf(chapter).filter((s) => s.kind === "dungeon");

  it("is the step's own floor, or the last one before it in its chapter", () => {
    const [first, second] = floorsOf("3");
    expect(floorReached({ chapterId: "3", sectionId: second!.id })).toBe(second!.id);
    const own = sectionsOf("3");
    const afterFirst = own[own.findIndex((s) => s.id === first!.id) + 1]!;
    if (afterFirst.kind !== "dungeon")
      expect(floorReached({ chapterId: "3", sectionId: afterFirst.id })).toBe(first!.id);
  });

  it("is the last floor of an earlier chapter at a chapter's beginning", () => {
    expect(floorReached({ chapterId: "3" })).toBe(floorsOf("2").at(-1)!.id);
    expect(floorReached({ chapterId: "1" })).toBeUndefined();
  });
});
