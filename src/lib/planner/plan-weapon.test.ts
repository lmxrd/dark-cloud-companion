import { describe, expect, test } from "vitest";
import { acquisitionOptions, getWeapon } from "@/lib/planner/inputs/sources";
import { acquireChapter } from "@/lib/planner/types";
import { resultToGuide } from "@/lib/planner/to-guide/guide";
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

  test("a later start takes a stronger start weapon only within the allowance of the least ABS", async () => {
    // Last Resort from chapter 6: Wild Cat has 59% of the Attack the chapter's first floor calls
    // for as bought, Star Breaker (the cheapest start) 35%. With the Indestructible Coin no longer
    // bought (it is sold only until Donny is recruited), Durable comes from a sphere and a plan from
    // Wild Cat costs about 15% more ABS (2026-12-15: 39,285 against 34,201), beyond the allowance.
    expect(startStrength("wild-cat", 6)).toBeGreaterThan(startStrength("star-breaker", 6));
    const r = await planWeapon({ target: "last-resort", fromChapter: 6 });
    expect(r.errors).toEqual([]);
    expect(r.options.chooseStart).toBe(true);
    expect(r.options.route[0]).toBe("star-breaker");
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

  test("never buys Donny's coins by default, and with recruitLate only to chapter 4", async () => {
    const DONNY = ["Dark Coin", "Indestructible Coin"];
    const coins = (r: Awaited<ReturnType<typeof planWeapon>>) =>
      r.steps.flatMap((s) =>
        s.synths.flatMap((u) =>
          u.kind === "item" && DONNY.includes(u.name) ? [{ name: u.name, chapter: s.chapter }] : [],
        ),
      );
    const options = {
      target: "smash-wrench",
      toChapter: 4,
      abilities: ["dark", "durable"] as const,
    };
    const plain = await planWeapon({ ...options, abilities: [...options.abilities] });
    expect(plain.errors).toEqual([]);
    expect(coins(plain)).toEqual([]);
    const late = await planWeapon({
      ...options,
      abilities: [...options.abilities],
      recruitLate: true,
    });
    expect(late.errors).toEqual([]);
    expect(coins(late).length).toBeGreaterThan(0);
    expect(coins(late).every((c) => c.chapter <= 4)).toBe(true);
    // Its guide says to buy them before recruiting Donny.
    const guide = resultToGuide(late, { title: "t", label: "Balanced", spBonus: 1 });
    const noted = guide.steps.filter((st) => st.notes.includes("before recruiting Donny"));
    expect(noted.length).toBeGreaterThan(0);
    expect(noted[0].notes).toContain("Woody Tailor stops selling it then.");
    const gildaMax = await planWeapon({ target: "smash-wrench", variant: "gilda-max" });
    expect(coins(gildaMax)).toEqual([]);
  }, 240_000);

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
    // A soft cap: passed only in the last chapter, when the plan could not finish otherwise.
    for (const s of r.steps)
      if (s.weaponId !== "grade-zero")
        expect(s.levelTo, s.weaponId).toBeLessThanOrEqual(s.chapter < 7 ? 3 : 6);
  }, 120_000);

  test("takes start gilda as a whole number", () => {
    const late = { target: "island-king", start: { weapon: "sword-of-zeus" }, fromChapter: 7 };
    expect(() => resolveOptions({ ...late, startGilda: -1 })).toThrow(PlanOptionsError);
    expect(resolveOptions({ ...late, startGilda: 500 }).startGilda).toBe(500);
  });

  test("never makes a dearer plan for gilda held at the start", async () => {
    // Planned chapter by chapter, the extra gilda once went on early crystals that cost more ABS
    // later: Sargatanas from chapter 3, 19,992 ABS with none and 28,784 with 10,000.
    const options = {
      target: "sargatanas",
      fromChapter: 3,
      toChapter: 5,
      items: ["crystals" as const],
    };
    const abs = (r: Awaited<ReturnType<typeof planWeapon>>) =>
      r.spent.reduce((n, x) => n + x.abs, 0);
    const none = await planWeapon(options);
    const held = await planWeapon({ ...options, startGilda: 10_000 });
    expect(none.errors).toEqual([]);
    expect(held.errors).toEqual([]);
    expect(held.finished).toBe(5);
    expect(abs(held)).toBeLessThanOrEqual(abs(none));
  }, 120_000);
});
