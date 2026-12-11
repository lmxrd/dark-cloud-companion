import { describe, expect, test } from "vitest";
import { acquisitionOptions, getWeapon } from "@/lib/planner/sources";
import { acquireChapter } from "@/lib/planner/types";
import { buildPlan } from "./build";
import { longestChain, PlanOptionsError, planWeapon, resolveOptions } from "./plan-weapon";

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
  test("default to chapters 2–7, no abilities, the target's base stats and the longest chain", () => {
    const r = resolveOptions({ target: "grade-zero" });
    expect(r).toMatchObject({ fromChapter: 2, toChapter: 7, abilities: [], route: GZ });
    expect(r.endStats).toEqual(getWeapon("grade-zero").baseStats);
    expect(r.endDurability).toBe(0);
    expect(r.start).toBeUndefined();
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
    [{ target: "grade-zero", variant: "gilda-max" as const, toChapter: 7 }, /chapter 8 alone/],
    [
      { target: "grade-zero", variant: "gilda-max" as const, route: GZ, searchRoutes: true },
      /give no route/,
    ],
    [{ target: "grade-zero", endDurability: 100 }, /endDurability/],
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

  test("a Gilda max plan is in chapter 8, with crystals and gems, every route searched", () => {
    const r = resolveOptions({ target: "grade-zero", variant: "gilda-max" });
    expect([r.fromChapter, r.toChapter, r.items]).toEqual([8, 8, ["crystals", "gems"]]);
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

  test("plans the way up in one pass, the abilities required on the target only", async () => {
    const abilities = ["poison", "steal", "wealth", "absorb"] as const;
    const opts = {
      target: "flamingo",
      route: ["turkey", "flamingo"],
      toChapter: 5,
      abilities: [...abilities],
      endStats: getWeapon("flamingo").maxStats,
    };
    expect(() => resolveOptions({ ...opts, wayUp: true, variant: "gilda-max" })).toThrow(
      PlanOptionsError,
    );
    const r = await planWeapon({ ...opts, wayUp: true });
    expect(r.wayUp).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.finished).toBe(5);
    expect(r.steps.every((s) => s.chapter === 5)).toBe(true);
    expect([...r.state.abilities].sort()).toEqual(expect.arrayContaining([...abilities].sort()));
    // Cheaper than the same plan made chapter by chapter, each the best of the small solve's
    // variants (with one, the planner's default, either can be the cheaper: the variant suits
    // one way more than the other).
    const best = (wayUp: boolean) =>
      buildPlan({
        route: opts.route,
        wanted: opts.abilities,
        spBonus: 1,
        finishBy: opts.toChapter,
        endStats: opts.endStats,
        endDurability: 0,
        runs: 12,
        ...(wayUp ? { wayUp } : {}),
      }).then((x) => x.spent.reduce((n, s) => n + s.abs, 0));
    expect(await best(true)).toBeLessThan(await best(false));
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
