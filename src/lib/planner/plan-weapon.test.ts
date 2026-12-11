import { describe, expect, test } from "vitest";
import { acquisitionOptions, getWeapon } from "@/lib/planner/inputs/sources";
import { acquireChapter } from "@/lib/planner/types";
import {
  longestChain,
  PlanOptionsError,
  planWeapon,
  resolveOptions,
  startStrength,
  VARIANT_RULES,
} from "./plan-weapon";

const GZ = [
  "battle-wrench",
  "true-battle-wrench",
  "drill-wrench",
  "smash-wrench",
  "stinger-wrench",
  "poison-wrench",
  "sigma-breaker",
  "grade-zero",
];

describe("planWeapon's options", () => {
  test("default to the variant's rules: Balanced, chapters 2–7, a maxed weapon on the longest chain", () => {
    const r = resolveOptions({ target: "grade-zero" });
    const rules = VARIANT_RULES.balanced;
    expect(r).toMatchObject({ variant: "balanced", fromChapter: 2, toChapter: 7, route: GZ });
    expect(r).toMatchObject({ floor: rules.floor, items: rules.items, spBonus: rules.spBonus });
    expect(r.abilities).toEqual([...rules.abilities].sort());
    expect(r.endStats).toEqual(getWeapon("grade-zero").maxStats);
    expect(r.start).toBeUndefined();
  });

  test("Gilda max defaults to chapter 8 and every route; any option overrides a default", () => {
    const g = resolveOptions({ target: "grade-zero", variant: "gilda-max" });
    expect(g).toMatchObject({
      fromChapter: 8,
      toChapter: 8,
      floor: 0,
      items: ["all"],
    });
    expect(g.routes!.length).toBeGreaterThan(1);
    const o = resolveOptions({
      target: "grade-zero",
      abilities: [],
      endStats: { at: 100, du: 0 },
      floor: 0,
      items: ["crystals"],
    });
    expect(o).toMatchObject({ abilities: [], floor: 0, items: ["crystals"] });
    expect(o.endStats.du).toBe(0);
    expect(o.endStats.at).toBe(100);
    expect(() => resolveOptions({ target: "grade-zero", variant: "nope" as "balanced" })).toThrow(
      PlanOptionsError,
    );
  });

  test("the default route is the same every time and starts from the start weapon when given", () => {
    expect(longestChain("grade-zero", 7)).toEqual(longestChain("grade-zero", 7));
    expect(
      resolveOptions({ target: "island-king", start: { weapon: "sword-of-zeus" } }).route,
    ).toEqual(["sword-of-zeus", "island-king"]);
  });

  test("a later start holds the route's first weapon, its SP taken as spent", () => {
    const r = resolveOptions({
      target: "grade-zero",
      route: GZ.slice(4),
      fromChapter: 5,
      start: { level: 6, stats: { at: 60 } },
    });
    expect(r.start).toEqual({
      chapter: 5,
      weaponId: "stinger-wrench",
      level: 6,
      sp: 0,
      stats: { at: 60 },
    });
  });

  test("a later start keeps the strongest start weapon within the allowance of the least ABS", async () => {
    // Grade Zero from chapter 5: Poison Wrench meets the chapter's first floor as bought, Smash
    // Wrench (the cheapest start, about 2.5% less ABS) only half way.
    expect(startStrength("poison-wrench", 5)).toBe(1);
    expect(startStrength("smash-wrench", 5)).toBeLessThan(1);
    const r = await planWeapon({ target: "grade-zero", fromChapter: 5 });
    expect(r.errors).toEqual([]);
    expect(r.options.chooseStart).toBe(true);
    expect(r.options.route[0]).toBe("poison-wrench");
  }, 300_000);

  test("a later start with no weapon chooses it: the longest chain from each weapon to be had", () => {
    const r = resolveOptions({ target: "grade-zero", fromChapter: 6 });
    expect(r.start).toBeUndefined();
    const starts = r.routes!.map((x) => x[0]);
    expect(new Set(starts).size).toBe(starts.length);
    expect(starts).toEqual(expect.arrayContaining(["battle-wrench", "poison-wrench"]));
    for (const x of r.routes!) {
      expect(x.at(-1)).toBe("grade-zero");
      expect(
        acquisitionOptions(x[0]).some((a) => a.kind !== "have" && acquireChapter(a) <= 6),
      ).toBe(true);
    }
    expect(r.route).toEqual(r.routes![0]);
    expect(r.chooseStart).toBe(true);
    // From the beginning, or with a route or a start weapon, the route is the one given or the longest.
    expect(resolveOptions({ target: "grade-zero" }).routes).toBeUndefined();
    expect(
      resolveOptions({ target: "grade-zero", fromChapter: 6, route: GZ }).routes,
    ).toBeUndefined();
  });

  test.each([
    [{ target: "grade-zero", route: GZ.slice(0, -1) }, /must end with the target/],
    [
      { target: "grade-zero", route: GZ, start: { weapon: "drill-wrench" } },
      /must start with the start weapon/,
    ],
    [{ target: "grade-zero", route: ["battle-wrench", "grade-zero"] }, /does not build up into/],
    [{ target: "grade-zero", start: { weapon: "classic-gun" } }, /no build-up path/],
    [{ target: "grade-zro" }, /did you mean grade-zero/],
    [{ target: "grade-zero", fromChapter: 5, toChapter: 4 }, /toChapter/],
    [{ target: "grade-zero", endStats: { at: 9999 } }, /over grade-zero's maximum/],
    [
      { target: "grade-zero", variant: "gilda-max" as const, route: GZ, searchRoutes: true },
      /give no route/,
    ],
    [{ target: "grade-zero", endStats: { du: 100 } }, /du 100 is over/],
    [{ target: "grade-zero", endStats: { attack: 1 } as never }, /'attack' is not one of/],
  ])("fail on options they can't plan (%#)", (o, message) => {
    expect(() => resolveOptions(o)).toThrow(PlanOptionsError);
    expect(() => resolveOptions(o)).toThrow(message);
  });
});

describe("planWeapon", () => {
  test("gives the same plan for the same options", async () => {
    const options = {
      target: "island-king",
      start: { weapon: "sword-of-zeus" },
      fromChapter: 7,
      endStats: { at: 150 },
    };
    const [a, b] = [await planWeapon(options), await planWeapon(options)];
    expect(a.finished).toBe(7);
    expect(a.errors).toEqual([]);
    expect(b.steps).toEqual(a.steps);
    expect(b.spent).toEqual(a.spent);
  }, 120_000);

  test("a Gilda max plan is in chapter 8 by default, with every item sold, every route searched", () => {
    const r = resolveOptions({ target: "grade-zero", variant: "gilda-max" });
    expect([r.fromChapter, r.toChapter, r.items]).toEqual([8, 8, ["all"]]);
    expect(r.start).toBeUndefined();
    expect(r.routes!.length).toBeGreaterThan(1);
    expect(r.routes).toContainEqual(r.route);
    expect(resolveOptions({ target: "grade-zero", variant: "gilda-max", route: GZ }).routes).toBe(
      undefined,
    );
  });

  test("plans Gilda max for the least ABS over the routes, with any gilda", async () => {
    const r = await planWeapon({ target: "smash-wrench", variant: "gilda-max" });
    expect(r.finished).toBe(8);
    expect(r.errors).toEqual([]);
    expect(r.steps.every((s) => s.chapter === 8)).toBe(true);
    const abs = (x: typeof r) => x.spent.reduce((n, s) => n + s.abs, 0);
    for (const route of resolveOptions({ target: "smash-wrench", variant: "gilda-max" }).routes!) {
      const one = await planWeapon({ target: "smash-wrench", variant: "gilda-max", route });
      if (one.finished !== undefined && !one.errors.length)
        expect(abs(r)).toBeLessThanOrEqual(abs(one));
    }
  }, 120_000);

  test("plans Gilda max over several chapters by the story's rules, gilda free", async () => {
    const r = await planWeapon({
      target: "flamingo",
      variant: "gilda-max",
      route: ["turkey", "flamingo"],
      fromChapter: 2,
      toChapter: 5,
    });
    expect(r.errors).toEqual([]);
    expect(r.finished).toBeLessThanOrEqual(5);
    // The schedule's Attack goal over several chapters; no grinding from the start.
    expect(r.schedule).toBe(true);
    expect(r.steps.some((s) => s.chapter < 5)).toBe(true);
    const one = await planWeapon({ target: "flamingo", variant: "gilda-max" });
    expect(one.schedule).toBeUndefined();
  }, 120_000);

  test("brings durability with items once the stats are met, not with levels alone", async () => {
    // Low stats and durability maxed: the solve used to stop once the stats were met and level
    // the rest (Grade Zero +41, 297,344 ABS).
    const r = await planWeapon({
      target: "grade-zero",
      variant: "gilda-max",
      route: ["poison-wrench", "sigma-breaker", "grade-zero"],
      abilities: [],
      endStats: { at: 150, du: 99, fl: 100, ch: 0, li: 150, cy: 0, sm: 0, ex: 0, be: 150, sc: 100 },
    });
    expect(r.errors).toEqual([]);
    expect(r.state.stats.du).toBe(99);
    expect(r.spent.reduce((n, x) => n + x.abs, 0)).toBeLessThan(20_000);
    expect(r.steps.at(-1)!.synths.some((u) => u.kind === "item" && u.name === "Sticky Clay")).toBe(
      true,
    );
  }, 120_000);

  test("plans Flamingo by the same rules as any weapon", async () => {
    const r = await planWeapon({ target: "flamingo", route: ["turkey", "flamingo"], toChapter: 5 });
    expect(r.errors).toEqual([]);
    expect(r.finished).toBe(5);
    expect(r.schedule).toBe(true);
    expect([...r.state.abilities].sort()).toEqual(
      expect.arrayContaining([...VARIANT_RULES.balanced.abilities].sort()),
    );
  }, 600_000);

  test("keeps the weapons on the way to the highest level asked, +6 by default", async () => {
    expect(resolveOptions({ target: "grade-zero" }).maxLevel).toBe(6);
    for (const bad of [0, 100, 2.5])
      expect(() => resolveOptions({ target: "grade-zero", maxLevel: bad })).toThrow(
        PlanOptionsError,
      );
    const route = GZ.slice(-3);
    const r = await planWeapon({
      target: "grade-zero",
      route,
      start: { weapon: route[0] },
      fromChapter: 6,
      maxLevel: 3,
      abilities: ["poison"],
      endStats: { at: 120 },
    });
    expect(r.errors).toEqual([]);
    for (const s of r.steps)
      if (s.weaponId !== "grade-zero") expect(s.levelTo, s.weaponId).toBeLessThanOrEqual(3);
  }, 120_000);

  test("takes start gilda as a whole number", () => {
    const late = { target: "island-king", start: { weapon: "sword-of-zeus" }, fromChapter: 7 };
    expect(() => resolveOptions({ ...late, startGilda: -1 })).toThrow(PlanOptionsError);
    expect(resolveOptions({ ...late, startGilda: 500 }).startGilda).toBe(500);
  });
});
