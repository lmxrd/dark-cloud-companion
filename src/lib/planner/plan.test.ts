import { describe, expect, test } from "vitest";
import { freshState } from "@/lib/weapons/mechanics";
import { itemCandidates } from "./candidates";
import { findChains, isRoute, planPath, startOptions, STORY_DEFAULTS } from "./plan";
import { getWeapon } from "./sources";

const start = (id: string) => freshState(getWeapon(id));

describe("findChains", () => {
  test("Battle Wrench reaches Drill Wrench directly and via True Battle Wrench", () => {
    const chains = findChains("battle-wrench", "drill-wrench", 8).map((c) => c.join(">"));
    expect(chains).toContain("battle-wrench>drill-wrench");
    expect(chains).toContain("battle-wrench>true-battle-wrench>drill-wrench");
  });

  test("kill requirements from late chapters block early plans", () => {
    expect(findChains("battle-wrench", "grade-zero", 5)).toEqual([]);
    expect(findChains("battle-wrench", "grade-zero", 7).length).toBeGreaterThan(0);
  });
});

describe("planPath", () => {
  test("reaches Smash Wrench cheaply and the result is simulator-valid", async () => {
    const r = await planPath({
      start: start("battle-wrench"),
      targetId: "smash-wrench",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 3,
      spBonus: 1,
    });
    expect(r.status).toBe("ok");
    expect(r.simulation!.errors).toEqual([]);
    expect(r.simulation!.state.weaponId).toBe("smash-wrench");
    expect(r.simulation!.cost.abs).toBeLessThan(2000);
  }, 60000);

  test("Grade Zero by chapter 7 with least ABS beats the FAQ's full recipe (24160 ABS, which also maxes stats and abilities)", async () => {
    const r = await planPath({
      start: start("battle-wrench"),
      targetId: "grade-zero",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 7,
      spBonus: 1,
    });
    expect(r.status).toBe("ok");
    expect(r.simulation!.errors).toEqual([]);
    expect(r.simulation!.cost.abs).toBeLessThan(24160);
  }, 60000);

  test("no plan when a required enemy cannot be reached yet", async () => {
    const r = await planPath({
      start: start("battle-wrench"),
      targetId: "legend",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 4,
      spBonus: 1,
    });
    expect(r.status).toBe("no-path");
  });
});

describe("gilda budget and chapters", () => {
  test("a gilda budget changes the plan away from expensive gems", async () => {
    const common = {
      start: start("battle-wrench"),
      targetId: "stinger-wrench",
      objective: "abs" as const,
      goal: { kind: "reach" as const },
      maxChapter: 8,
      spBonus: 1,
    };
    const free = await planPath(common);
    const capped = await planPath({ ...common, maxGilda: 3000 });
    expect(free.status).toBe("ok");
    expect(capped.status).toBe("ok");
    expect(capped.simulation!.cost.gilda).toBeLessThanOrEqual(3000);
    expect(capped.simulation!.cost.abs).toBeGreaterThanOrEqual(free.simulation!.cost.abs);
  }, 60000);
});

test("earliestChapter follows enemy kill requirements", async () => {
  const { earliestChapter } = await import("./plan");
  expect(earliestChapter("battle-wrench", "drill-wrench")).toBe(1);
  expect(earliestChapter("battle-wrench", "grade-zero")).toBe(7);
});

describe("optimal start search", () => {
  test("startOptions lists every start by its cheapest acquisition, starting equipment too", () => {
    const opts = startOptions("smash-wrench", 4);
    // Max's starting wrench is never assumed owned: it is bought like any other start.
    expect(opts).toContainEqual({
      weaponId: "battle-wrench",
      acquire: { kind: "shop", shop: "Milane's Weapon Shop", price: 200, chapter: 1 },
    });
    expect(opts.every((o) => o.acquire.kind !== "have")).toBe(true);
    expect(opts).toContainEqual({
      weaponId: "drill-wrench",
      acquire: { kind: "shop", shop: "Milane's Weapon Shop", price: 350, chapter: 2 },
    });
    // The target itself can be bought; the cheapest option (invention) wins over the shop price.
    expect(opts).toContainEqual({
      weaponId: "smash-wrench",
      acquire: { kind: "invent", chapter: 3, gilda: 400 },
    });
    // Inventions from a later chapter are out of reach.
    expect(opts.map((o) => o.weaponId)).not.toContain("stinger-wrench");
    expect(opts.map((o) => o.weaponId)).not.toContain("true-battle-wrench");
  });

  test("a start that must be had early is the cheapest way to have it by then", () => {
    // Bell Trigger is cheapest in a chapter 3 shop (400 gilda) but can be invented in chapter 2.
    const late = startOptions("supernova", 8).find((o) => o.weaponId === "bell-trigger");
    expect(late?.acquire).toMatchObject({ kind: "shop", price: 400, chapter: 3 });
    const early = startOptions("supernova", 8, 2).find((o) => o.weaponId === "bell-trigger");
    expect(early?.acquire).toMatchObject({ kind: "invent", chapter: 2, gilda: 620 });
  });

  test("buys the target outright when that is cheaper than building it", async () => {
    // Reaching the Smash Wrench costs ~700 ABS from the root, but the weapon itself can be
    // invented for 400 gilda — with least ABS the planner should buy it instead.
    const r = await planPath({
      start: start("battle-wrench"),
      optimalStart: true,
      targetId: "smash-wrench",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 8,
      spBonus: 1,
    });
    expect(r.status).toBe("ok");
    expect(r.simulation!.errors).toEqual([]);
    expect(r.plan!.stages).toEqual([{ weaponId: "smash-wrench", levelTo: 0, synths: [] }]);
    expect(r.acquire).toEqual({ kind: "invent", chapter: 3, gilda: 400 });
    expect(r.simulation!.cost.abs).toBe(0);
    expect(r.simulation!.cost.gilda).toBe(400);
  }, 240000);

  test("keeps the root start when building up the whole line is cheapest (Grade Zero)", async () => {
    const root = await planPath({
      start: start("battle-wrench"),
      targetId: "grade-zero",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 7,
      spBonus: 1,
    });
    const opt = await planPath({
      start: start("battle-wrench"),
      optimalStart: true,
      targetId: "grade-zero",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 7,
      spBonus: 1,
    });
    expect(root.status).toBe("ok");
    expect(opt.status).toBe("ok");
    expect(opt.simulation!.errors).toEqual([]);
    // Early weapons level up for far less ABS than late ones and every build-up carries the
    // stats forward, so the whole line from the Battle Wrench is genuinely the cheapest start.
    expect(opt.acquire).toEqual({
      kind: "shop",
      shop: "Milane's Weapon Shop",
      price: 200,
      chapter: 1,
    });
    expect(opt.plan!.stages[0].weaponId).toBe("battle-wrench");
    expect(opt.simulation!.cost.abs).toBeLessThanOrEqual(root.simulation!.cost.abs);
  }, 240000);

  test("the acquisition price counts toward the gilda budget and the plan cost", async () => {
    // Building the Smash Wrench from the root needs at least 510 gilda of synth items, so a
    // 500-gilda budget rules the root build out; buying the weapon (invention, 400) still fits.
    const r = await planPath({
      start: start("battle-wrench"),
      optimalStart: true,
      targetId: "smash-wrench",
      objective: "gilda",
      goal: { kind: "reach" },
      maxChapter: 8,
      spBonus: 1,
      maxGilda: 500,
    });
    expect(r.status).toBe("ok");
    expect(r.simulation!.errors).toEqual([]);
    expect(r.acquire).toEqual({ kind: "invent", chapter: 3, gilda: 400 });
    expect(r.simulation!.cost.gilda).toBe(400);
    // Without a budget the same search picks the cheapest overall, but the purchase price is
    // always part of the reported cost.
    const free = await planPath({
      start: start("battle-wrench"),
      optimalStart: true,
      targetId: "smash-wrench",
      objective: "gilda",
      goal: { kind: "reach" },
      maxChapter: 8,
      spBonus: 1,
    });
    expect(free.status).toBe("ok");
    expect(free.simulation!.errors).toEqual([]);
    const price =
      free.acquire?.kind === "shop"
        ? free.acquire.price
        : free.acquire?.kind === "invent"
          ? free.acquire.gilda
          : 0;
    expect(free.simulation!.cost.gilda).toBeGreaterThanOrEqual(price);
  }, 240000);
});

describe("ability goals", () => {
  test("side weapons' spheres, not coins, give the finished weapon the wanted abilities", async () => {
    const r = await planPath({
      start: start("battle-wrench"),
      targetId: "smash-wrench",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 8,
      spBonus: 1,
      abilities: ["poison", "dark"],
    });
    expect(r.status).toBe("ok");
    expect(r.simulation!.errors).toEqual([]);
    expect(r.simulation!.state.abilities).toEqual(expect.arrayContaining(["poison", "dark"]));
    expect(r.abilitiesMissing).toBeUndefined();
    const last = r.plan!.stages.at(-1)!;
    expect(last.synths.some((s) => s.kind === "item" && s.name.endsWith(" Coin"))).toBe(false);
    const sphereAbilities = last.synths.flatMap((s) =>
      s.kind === "sphere" ? getWeapon(s.recipe.stages.at(-1)!.weaponId).abilities : [],
    );
    expect(sphereAbilities).toEqual(expect.arrayContaining(["poison", "dark"]));
  }, 60000);

  test("with coins as the cheaper option, bought coins replace the spheres", async () => {
    const r = await planPath({
      start: start("battle-wrench"),
      targetId: "smash-wrench",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 8,
      spBonus: 1,
      abilities: ["poison", "dark"],
      abilitySource: "cheapest",
    });
    expect(r.status).toBe("ok");
    expect(r.simulation!.errors).toEqual([]);
    const last = r.plan!.stages.at(-1)!;
    expect(last.synths.some((s) => s.kind === "item" && s.name === "Poison Coin")).toBe(true);
    expect(last.synths.some((s) => s.kind === "item" && s.name === "Dark Coin")).toBe(true);
    expect(last.synths.some((s) => s.kind === "sphere")).toBe(false);
  }, 60000);

  test("abilities neither a sphere nor a coin can give yet are reported as missing, the rest are still added", async () => {
    const r = await planPath({
      start: start("battle-wrench"),
      targetId: "smash-wrench",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 3,
      spBonus: 1,
      abilities: ["poison", "absorb"],
    });
    expect(r.status).toBe("ok");
    expect(r.abilitiesMissing).toEqual(["absorb"]);
    expect(r.simulation!.state.abilities).toContain("poison");
  }, 60000);

  test("an opposite ability on the weapon takes a second coin", async () => {
    // Thorn Armlet is born with Poverty; Wealth needs two coins (cancel, then add).
    const r = await planPath({
      start: start("magic-brassard"),
      targetId: "pocklekul",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 8,
      spBonus: 1,
      abilities: ["wealth"],
    });
    expect(r.status).toBe("ok");
    expect(r.simulation!.state.abilities).toContain("wealth");
  }, 90000);
});

describe("a given route", () => {
  const love = [
    "magic-brassard",
    "bandit-brassard",
    "thorn-armlet",
    "pocklekul",
    "athenas-armlet",
    "sun-armlet",
    "mobius-bangle",
    "love",
  ];

  test("is checked on its own: each weapon builds up into the next, its kills met in time", () => {
    expect(isRoute(love, "love", 8)).toBe(true);
    // The Mobius Bangle's enemies are only met in chapter 7.
    expect(isRoute(love, "love", 6)).toBe(false);
    expect(isRoute(love.slice(0, -1), "love", 8)).toBe(false);
    expect(isRoute(["magic-brassard", "pocklekul", "love"], "love", 8)).toBe(false);
  });

  test("does not depend on surviving the search's caps", () => {
    // Love's route is the 9th of the 17 chains the search finds from Magic Brassard and it keeps 12
    // per start: a little further down and the plan would have been "no path".
    const found = findChains("magic-brassard", "love", 8);
    expect(found.some((c) => c.join() === love.join())).toBe(true);
    expect(found.length).toBeGreaterThan(12);
  });
});

describe("item pools", () => {
  test("cheap is the everyday +2 items (Conda's Goods, Antidote Drink, Knight Boots for Attack); crystals adds the crystals", () => {
    const cheap = itemCandidates({ maxChapter: 8, pool: "cheap" }).map((i) => i.name);
    expect(cheap).toEqual(expect.arrayContaining(["Scrap of Metal", "Antidote Drink"]));
    // Attack has no cheaper item: without Knight Boots it could only come from more side weapons.
    expect(cheap).toContain("Knight Boots");
    expect(cheap).toHaveLength(9);
    expect(cheap.some((n) => n.endsWith("Crystal"))).toBe(false);
    const crystals = itemCandidates({ maxChapter: 8, pool: "crystals" }).map((i) => i.name);
    expect(crystals).toContain("Flame Crystal");
  });
});

describe("following the story", () => {
  test("stages get chapters in order, use only what is available by then, and simulate cleanly", async () => {
    const r = await planPath({
      start: start("battle-wrench"),
      targetId: "smash-wrench",
      objective: "abs",
      goal: { kind: "max" },
      maxChapter: 8,
      spBonus: 1,
      itemPool: "cheap",
      progression: {
        grindShare: 0.2,
        delayCost: 10000,
        levelCap: 10,
        finalLevelCap: 15,
        startBy: 2,
      },
      timeLimitSec: 20,
    });
    expect(r.status).toBe("ok");
    expect(r.simulation!.errors).toEqual([]);
    const chapters = r.stageChapters!;
    expect(chapters).toHaveLength(r.plan!.stages.length);
    expect([...chapters].sort((a, b) => a - b)).toEqual(chapters);
    for (const s of r.plan!.stages.slice(0, -1)) expect(s.levelTo).toBeLessThanOrEqual(10);
    const cheap = new Set(itemCandidates({ maxChapter: 8, pool: "cheap" }).map((i) => i.name));
    for (const s of r.plan!.stages)
      for (const u of s.synths) if (u.kind === "item") expect(cheap.has(u.name)).toBe(true);
    // Items for Attack alone (Knight Boots) only go on the last weapon.
    for (const s of r.plan!.stages.filter((s) => s.weaponId !== r.plan!.stages.at(-1)!.weaponId))
      expect(s.synths.some((u) => u.kind === "item" && u.name === "Knight Boots")).toBe(false);
  }, 120000);

  test("a saved solution starts the next solve: a plan from the start, never a worse one", async () => {
    const req = {
      start: start("battle-wrench"),
      targetId: "smash-wrench",
      objective: "abs" as const,
      goal: { kind: "max" as const },
      maxChapter: 8,
      spBonus: 1,
      itemPool: "cheap" as const,
      route: ["battle-wrench", "true-battle-wrench", "drill-wrench", "smash-wrench"],
      progression: STORY_DEFAULTS,
      timeLimitSec: 20,
    };
    const first = await planPath(req);
    expect(first.status).toBe("ok");
    expect(first.solution).toBeDefined();
    // Saved values name items and spheres, not list positions.
    expect(Object.keys(first.solution!.values).some((k) => k.includes("|item:"))).toBe(true);
    const again = await planPath({ ...req, warmStart: first.solution, timeLimitSec: 5 });
    expect(again.status).toBe("ok");
    const solve = again.solves![0];
    expect(solve.stats?.start?.matched).toBeGreaterThan(0);
    // A start that is taken is the first plan, there before any search (0.07 s here); a start
    // HiGHS rejects leaves a cold solve, whose first plan takes seconds and which in a quarter of
    // the time doesn't reach the first solve's value. Both must hold, or a rejected start that a
    // lucky cold solve makes up for would pass (as it did while two recipes shared one saved name).
    expect(solve.stats?.firstSec).toBeLessThan(1);
    expect(solve.value!).toBeLessThanOrEqual(first.solves!.at(-1)!.value! + 1e-6);
    expect(again.simulation!.cost.abs).toBeLessThanOrEqual(first.simulation!.cost.abs);
  }, 120000);
});
