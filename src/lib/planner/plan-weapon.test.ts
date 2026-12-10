import { describe, expect, test } from "vitest";
import { getWeapon } from "@/lib/planner/sources";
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
    [{ target: "grade-zero", variant: "gilda-max" as const }, /not built yet/],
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

  test("spends no more gilda than the budget, and the start gilda besides the story's", async () => {
    const late = {
      target: "island-king",
      start: { weapon: "sword-of-zeus" },
      fromChapter: 7,
      endStats: { at: 150 },
    };
    const free = await planWeapon(late);
    const gilda = (r: typeof free) => r.spent.reduce((n, x) => n + x.gilda, 0);
    const cap = Math.floor(gilda(free) / 2);
    const capped = await planWeapon({ ...late, maxGilda: cap });
    expect(gilda(capped)).toBeLessThanOrEqual(cap);
    expect(capped.errors).toEqual([]);
    expect(() => resolveOptions({ ...late, maxGilda: -1 })).toThrow(PlanOptionsError);
  }, 120_000);
});
