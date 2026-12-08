import { describe, expect, it } from "vitest";
import { acquireGilda } from "@/lib/planner/types";
import { synthSourceByName } from "@/lib/planner/sources";
import { stepItems } from "./buildItems";
import { weaponGuides } from "./builtin";
import { deriveBuild } from "./derive";
import { planUse } from "./summary";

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

    // Items and coins together are everything the steps synth.
    const all = new Map<string, number>();
    for (const s of guide.steps) stepItems(s, all);
    const coins = new Map<string, number>();
    for (const c of use.coins) coins.set(c.name, (coins.get(c.name) ?? 0) + c.count);
    for (const [name, n] of all)
      if (synthSourceByName.get(name)?.ability) expect(coins.get(name)).toBe(n);
      else expect(perChapter.get(name)).toBe(n);

    // Each side weapon is counted once where it is made.
    const sideCount = use.sideWeapons.reduce((n, s) => n + s.count, 0);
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
