import { describe, expect, it } from "vitest";
import { acquireGilda } from "@/lib/planner/types";
import { stepItems } from "../guide/build-items";
import { buildTarget, planVariant, weaponGuides } from "./builtin";
import { deriveBuild } from "../guide/derive";
import { combinedUse, planBuildUps, planUse, type Use } from "./summary";
import { combinePlans } from "./combine/combined";
import { inItemSets, itemGroup } from "@/lib/planner/inputs/candidates";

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

describe("planBuildUps", () => {
  it("chains every plan from its start weapon to its target, each build-up in a chapter", () => {
    for (const g of weaponGuides.filter((g) => planVariant(g.id))) {
      const ups = planBuildUps(g);
      expect(ups.length, g.id).toBeGreaterThan(0);
      expect(ups[0].from, g.id).toBe(g.build!.weaponId);
      expect(ups.at(-1)!.to, g.id).toBe(buildTarget(g));
      ups.slice(1).forEach((u, i) => expect(u.from, g.id).toBe(ups[i].to));
      for (const u of ups) expect(u.chapter, `${g.id} ${u.to}`).toBeDefined();
    }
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

  // The planner's plans (a plan written by hand from a guide uses what the guide uses).
  it("knows every item the planners' built-in plans synth", () => {
    // Balanced plans' items are in a set of their own; Gilda max takes every item sold (`all`),
    // of which the ones in no smaller set are "other". Sticky Clay, for durability alone, is
    // "other" in any plan.
    for (const g of weaponGuides.filter((g) => planVariant(g.id) === "balanced"))
      for (const s of g.steps)
        for (const name of stepItems(s).keys())
          if (name !== "Sticky Clay") expect(itemGroup(name), name).not.toBe("other");
    for (const g of weaponGuides.filter((g) => planVariant(g.id) === "gilda-max"))
      for (const s of g.steps)
        for (const name of stepItems(s).keys()) expect(inItemSets(name, ["all"]), name).toBe(true);
  });
});

describe("combinedUse", () => {
  const plan = (target: string) =>
    weaponGuides.find((g) => g.id.startsWith(`${target}-`) && planVariant(g.id) === "balanced")!;
  const guides = ["island-king", "griffon-fork", "love"].map(plan);
  const add = (uses: Use[]) => {
    const items = new Map<string, number>();
    const sides = new Map<string, number>();
    for (const u of uses) {
      for (const [k, n] of u.items) items.set(k, (items.get(k) ?? 0) + n);
      for (const [k, n] of u.sideWeapons) sides.set(k, (sides.get(k) ?? 0) + n);
    }
    return {
      abs: uses.reduce((n, u) => n + u.abs, 0),
      gilda: uses.reduce((n, u) => n + u.gilda, 0),
      items,
      sides,
    };
  };
  const same = (a: ReturnType<typeof add>, b: Use, slack: number) => {
    expect(Math.abs(a.abs - b.abs)).toBeLessThanOrEqual(slack);
    expect(Math.abs(a.gilda - b.gilda)).toBeLessThanOrEqual(slack);
    expect(a.items).toEqual(new Map(b.items));
    expect(a.sides).toEqual(new Map(b.sideWeapons));
  };

  it.each([
    ["without", {}],
    ["with", { levelAhead: true, makeAhead: true }],
  ] as const)("adds up, %s what a chapter leaves over", (_, extra) => {
    const combined = combinePlans(guides, { buffer: 0.3, ...extra });
    const use = combinedUse(combined);
    // A chapter's total is its plans', the total is the chapters' and the plans'.
    for (const c of use.chapters) same(add(c.plans.map((p) => p.use)), c.total, c.plans.length);
    same(add(use.chapters.map((c) => c.total)), use.total, use.chapters.length);
    same(add(use.plans.map((p) => p.use)), use.total, use.plans.length);
    expect(use.plans.map((p) => p.guide)).toEqual(guides);
    // Each plan uses what it uses on its own, wherever its steps are placed (a step made ahead
    // only moves items between chapters), and costs what it costs on its own.
    for (const p of use.plans) {
      const own = planUse(p.guide, deriveBuild(p.guide)).total;
      expect(new Map(p.use.items)).toEqual(new Map(own.items));
      expect(new Map(p.use.sideWeapons)).toEqual(new Map(own.sideWeapons));
      expect(Math.abs(p.use.abs - own.abs)).toBeLessThanOrEqual(use.chapters.length);
      expect(Math.abs(p.use.gilda - own.gilda)).toBeLessThanOrEqual(use.chapters.length);
    }
  });
});
