import { describe, expect, it } from "vitest";
import { STAT_KEYS } from "@/lib/weapons/schemas";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { storyTotals } from "@/lib/planner/story/story";
import { buildPlan, levelTargets, sphereCap, startState } from "./build";

const ROUTE = [
  "long-sword",
  "broad-sword",
  "sax",
  "brave-ark",
  "rulers-sword",
  "cross-heinder",
  "sword-of-zeus",
  "island-king",
];
const WANTED = [
  "poison",
  "stop",
  "abs-up",
  "steal",
  "wealth",
  "dark",
  "durable",
  "absorb",
] as const;

describe("builder", () => {
  it("caps spheres per step by chapter", () => {
    expect([2, 3, 4, 5, 6, 7].map(sphereCap)).toEqual([2, 3, 3, 3, 4, 5]);
  });

  it("builds a valid Island King plan by chapter 7, within every chapter's share", async () => {
    const r = await buildPlan({ route: ROUTE, wanted: WANTED, spBonus: 1 });
    expect(r.errors).toEqual([]);
    expect(r.finished).toBeLessThanOrEqual(7);
    const goal = getWeapon("island-king").maxStats;
    for (const k of STAT_KEYS) expect(r.state.stats[k]).toBe(goal[k]);
    expect([...r.state.abilities].sort()).toEqual([...WANTED].sort());
    let gilda = 0;
    for (let c = 2; c <= 7; c++) {
      const pay = c === 2 ? storyTotals.abs[2] : storyTotals.abs[c] - storyTotals.abs[c - 1];
      expect(r.spent[c].abs).toBeLessThanOrEqual(r.level! * pay + 1e-6);
      gilda += r.spent[c].gilda;
      expect(gilda).toBeLessThanOrEqual(storyTotals.gilda[c]);
    }
    // Nothing before chapter 2, and no build-up before its kills.
    expect(Math.min(...r.steps.map((s) => s.chapter))).toBe(2);
    expect(r.steps.find((s) => s.weaponId === "cross-heinder")!.chapter).toBeGreaterThanOrEqual(6);
    expect(r.steps.find((s) => s.weaponId === "island-king")!.chapter).toBe(7);
  }, 300_000);
});

describe("builder, from a later start", () => {
  it("starts with a route weapon in a later chapter, spending only what the story pays from then", async () => {
    const r = await buildPlan({
      route: ROUTE,
      levelling: "usual" as const,
      wanted: WANTED,
      spBonus: 1,
      start: { chapter: 5, weaponId: "rulers-sword" },
    });
    expect(r.errors).toEqual([]);
    expect(r.finished).toBe(7);
    expect(r.acquire).toBeUndefined();
    expect(Math.min(...r.steps.map((s) => s.chapter))).toBe(5);
    expect(r.steps[0].weaponId).toBe("rulers-sword");
    expect(r.spent.slice(0, 5).every((x) => x.abs === 0 && x.gilda === 0)).toBe(true);
    let abs = 0;
    for (let c = 5; c <= 6; c++) {
      abs += r.spent[c].abs;
      expect(abs).toBeLessThanOrEqual(storyTotals.abs[c] - storyTotals.abs[4] + 1e-6);
    }
  }, 300_000);
});

describe("builder, late starts", () => {
  it.each([
    [7, "sword-of-zeus", 7],
    [8, "sword-of-zeus", 8],
  ])(
    "from chapter %i with %s finishes in chapter %i",
    async (chapter, weaponId, by) => {
      const r = await buildPlan({
        route: ROUTE,
        levelling: "usual" as const,
        wanted: WANTED,
        spBonus: 1,
        start: { chapter, weaponId },
      });
      expect(r.errors).toEqual([]);
      expect(r.finished).toBe(by);
      for (const a of WANTED) expect(r.state.abilities).toContain(a);
    },
    300_000,
  );
});

describe("start weapon as held", () => {
  it("is the weapon as built up into, then what the start gives", () => {
    const base = startState({ chapter: 5, weaponId: "sax" }, 1);
    const held = startState(
      { chapter: 5, weaponId: "sax", level: 5, stats: { at: 60 }, abilities: ["poison"] },
      1,
    );
    expect(held.level).toBe(5);
    expect(held.stats.at).toBe(60);
    expect(held.stats.fl).toBe(base.stats.fl);
    expect(held.sp).toBeGreaterThan(base.sp);
    expect(held.abilities).toEqual(["poison"]);
    expect(startState({ chapter: 5, weaponId: "sax", level: 5, sp: 3 }, 1).sp).toBe(3);
    expect(() => startState({ chapter: 5, weaponId: "sax", stats: { at: 999 } }, 1)).toThrow();
  });

  it("spreads only the levels a plan adds to it, never the held weapon's done ones", () => {
    const route = ["sax", "brave-ark"];
    // A plan that took Sax from +5 (held) to +6 and Brave Ark to +3: four levels' SP to spread.
    const plan = {
      steps: [
        { weaponId: "sax", levelTo: 6 },
        { weaponId: "brave-ark", levelTo: 3 },
      ],
    } as unknown as Parameters<typeof levelTargets>[0];
    const sp = (id: string) => getWeapon(id).spPerLevel + 1;
    const out = levelTargets(plan, route, 1, 6, { weaponId: "sax", level: 5 });
    expect(out[0]).toBeGreaterThanOrEqual(5);
    const spread = (out[0] - 5) * sp("sax") + out[1] * sp("brave-ark");
    const added = 1 * sp("sax") + 3 * sp("brave-ark");
    // As much SP as the plan's levels gave, to within the last level taken.
    expect(spread).toBeGreaterThanOrEqual(added);
    expect(spread - added).toBeLessThan(Math.max(sp("sax"), sp("brave-ark")));
  });

  it("builds a valid plan from a weapon held stronger", async () => {
    const r = await buildPlan({
      route: ROUTE,
      levelling: "usual" as const,
      wanted: WANTED,
      spBonus: 1,
      start: { chapter: 5, weaponId: "sax", level: 5, stats: { at: 60 }, abilities: ["poison"] },
    });
    expect(r.errors).toEqual([]);
    expect(r.finished).toBe(7);
    expect(r.steps[0]).toMatchObject({ weaponId: "sax", chapter: 5 });
  }, 300_000);
});

describe("builder, the small solve", () => {
  it("builds a valid Island King plan with the usual levelling, finished by chapter 7 within the story's pay", async () => {
    const r = await buildPlan({
      route: ROUTE,
      levelling: "usual" as const,
      wanted: WANTED,
      spBonus: 1,
    });
    expect(r.errors).toEqual([]);
    expect(r.finished).toBe(7);
    for (const k of STAT_KEYS) expect(r.state.stats[k]).toBeGreaterThanOrEqual(r.needs.target[k]);
    for (const a of WANTED) expect(r.state.abilities).toContain(a);
    let abs = 0;
    for (let c = 2; c <= 7; c++) {
      abs += r.spent[c].abs;
      expect(abs).toBeLessThanOrEqual(storyTotals.abs[c] + 1e-6);
    }
  }, 300_000);
});

describe("builder, the small solve, late start", () => {
  it("places the abilities still due on Sword of Zeus from chapter 7, not a level each on Island King", async () => {
    const r = await buildPlan({
      route: ROUTE,
      levelling: "usual" as const,
      wanted: WANTED,
      spBonus: 1,
      start: { chapter: 7, weaponId: "sword-of-zeus" },
    });
    expect(r.errors).toEqual([]);
    expect(r.finished).toBe(7);
    // Dark and Durable from spheres, their coins no longer bought (sold only until Donny is
    // recruited): 52,080 ABS on 2026-12-15, 50,000 before.
    expect(r.spent.reduce((n, x) => n + x.abs, 0)).toBeLessThan(55_000);
    // The abilities still due go on Sword of Zeus as spheres before the build-up.
    const zeus = r.steps.filter((s) => s.weaponId === "sword-of-zeus");
    expect(zeus.flatMap((s) => s.synths).filter((u) => u.kind === "sphere").length).toBeGreaterThan(
      0,
    );
  }, 300_000);
});
