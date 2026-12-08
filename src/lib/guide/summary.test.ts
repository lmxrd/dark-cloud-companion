import { describe, expect, it } from "vitest";
import { acquireGilda } from "@/lib/planner/types";
import { stepItems } from "./buildItems";
import { weaponGuides } from "./builtin";
import { deriveBuild } from "./derive";
import { planUse } from "./summary";
import { itemGroup } from "@/lib/planner/candidates";

describe("planUse", () => {
  it.each(weaponGuides.map((g) => [g.id, g] as const))("adds up %s", (_, guide) => {
    const d = deriveBuild(guide);
    const use = planUse(guide, d);

    // Every chapter once, in the plan's order, and the totals are their sums.
    const chapters = [...new Set(guide.steps.map((s) => s.chapterId))];
    expect(use.chapters.map((c) => c.chapter)).toEqual(chapters);
    expect(Math.abs(use.total.abs - d.total.abs)).toBeLessThanOrEqual(chapters.length);
    // The derived total has the start weapon's price in it, as the first chapter does.
    expect(Math.abs(use.total.gilda - d.total.gilda)).toBeLessThanOrEqual(chapters.length);
    expect(use.chapters[0].gilda).toBeGreaterThanOrEqual(acquireGilda(guide.build!.acquire));
    const perChapter = new Map<string, number>();
    for (const c of use.chapters)
      for (const [name, n] of c.items) perChapter.set(name, (perChapter.get(name) ?? 0) + n);
    expect(new Map(use.total.items)).toEqual(perChapter);

    // The items are everything the steps synth, coins included.
    const all = new Map<string, number>();
    for (const s of guide.steps) stepItems(s, all);
    expect(perChapter).toEqual(all);

    // Each side weapon is counted once where it is made.
    const count = (e: [string, number][]) => e.reduce((n, [, k]) => n + k, 0);
    const sideCount = count(use.total.sideWeapons);
    expect(use.chapters.reduce((n, c) => n + count(c.sideWeapons), 0)).toBe(sideCount);
    const made = guide.steps.reduce(
      (n, s) =>
        n +
        (s.prepare?.recipes.length ?? 0) +
        (s.build?.synths.filter((u) => u.kind === "sphere" && !u.prepared).length ?? 0),
      0,
    );
    expect(sideCount).toBe(made);
  });
});

describe("itemGroup", () => {
  it("puts coins apart from the item sets", () => {
    expect(itemGroup("Dark Coin")).toBe("coins");
    expect(itemGroup("Power Crystal")).toBe("crystals");
    expect(itemGroup("Gunpowder")).toBe("everyday");
    expect(itemGroup("Flame Crystal")).toBe("crystals");
    expect(itemGroup("Not an item")).toBe("other");
  });

  it("knows every item the built-in plans synth", () => {
    for (const g of weaponGuides)
      for (const s of g.steps)
        for (const name of stepItems(s).keys()) expect(itemGroup(name), name).not.toBe("other");
  });
});
