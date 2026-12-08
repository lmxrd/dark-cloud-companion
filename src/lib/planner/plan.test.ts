import { describe, expect, test } from "vitest";
import { freshState } from "@/lib/weapons/mechanics";
import { EVERYDAY_ITEMS, ITEM_SETS, itemCandidates, type ItemSet } from "./candidates";
import { findChains, isRoute, killsBy, planPath, startOptions, STORY_DEFAULTS } from "./plan";
import { getWeapon, itemAvailability } from "./sources";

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

  test("outside the story the chapter limits items and shops only: kills don't block a build-up", async () => {
    // Grade Zero's build-ups need kills from chapter 7 (see findChains above).
    const r = await planPath({
      start: start("battle-wrench"),
      targetId: "grade-zero",
      objective: "abs",
      goal: { kind: "reach" },
      maxChapter: 5,
      spBonus: 1,
    });
    expect(r.status).toBe("ok");
    expect(r.simulation!.errors).toEqual([]);
    expect(r.simulation!.state.weaponId).toBe("grade-zero");
  }, 60000);

  test("a least durability is met: durability is modelled only when asked for", async () => {
    const goal = { kind: "stats" as const, stats: {}, level: 0 };
    const common = {
      start: start("battle-wrench"),
      targetId: "smash-wrench",
      objective: "abs" as const,
      maxChapter: 3,
      spBonus: 1,
    };
    const plain = await planPath({ ...common, goal });
    const durable = await planPath({ ...common, goal: { ...goal, du: 25 } });
    expect(plain.status).toBe("ok");
    expect(durable.status).toBe("ok");
    expect(plain.simulation!.state.du).toBeLessThan(25);
    expect(durable.simulation!.errors).toEqual([]);
    expect(durable.simulation!.state.du).toBeGreaterThanOrEqual(25);
  }, 60000);

  test("following the story the chapter limits kills too", () => {
    expect(killsBy({ maxChapter: 5 })).toBe(8);
    expect(killsBy({ maxChapter: 5, progression: STORY_DEFAULTS })).toBe(5);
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

describe("item sets", () => {
  const names = (sets?: ItemSet[], maxChapter = 8) =>
    itemCandidates({ maxChapter, ...(sets ? { sets } : {}) }).map((i) => i.name);

  test("everyday (the default) is one +2 item per stat, Power Crystal for Attack", () => {
    expect(names().sort()).toEqual([...EVERYDAY_ITEMS].sort());
    expect(names(["everyday"])).toEqual(names());
    // A stat each: no two give the same stat.
    const stats = itemCandidates({ maxChapter: 8 }).map((i) => Object.keys(i.gains).join());
    expect(new Set(stats).size).toBe(stats.length);
    expect(names()).not.toContain("Knight Boots");
  });

  test("everyday items are those sold by the chapter", () => {
    // Power Crystal (Attack) is sold from chapter 3.
    expect(names(undefined, 2)).not.toContain("Power Crystal");
    expect(names(undefined, 3)).toContain("Power Crystal");
  });

  test("crystals are the +3 crystals and Power Crystal; gems are sold from chapter 8", () => {
    const crystals = names(["crystals"]);
    expect(crystals).toEqual(expect.arrayContaining(["Flame Crystal", "Power Crystal"]));
    expect(crystals.every((n) => n.endsWith(" Crystal"))).toBe(true);
    expect(names(["gems"], 7)).toEqual([]);
    expect(names(["gems"])).toEqual(expect.arrayContaining(["Ruby", "Diamond"]));
    // Moon and Sun Stone (gems that are never sold) stay out.
    expect(names(["gems"]).some((n) => /^(Moon|Sun) Stone$/.test(n))).toBe(false);
  });

  test("only items that can be bought", () => {
    for (const s of itemCandidates({ maxChapter: 8, sets: ITEM_SETS }))
      expect(itemAvailability(s.name).kind, s.name).toBe("buyable");
  });
});
