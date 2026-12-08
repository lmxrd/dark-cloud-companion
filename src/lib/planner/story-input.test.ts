// What a story solve of one chain is given (storyChainInput), without solving.
import { describe, expect, test } from "vitest";
import { freshState } from "@/lib/weapons/mechanics";
import {
  spentBefore,
  storyChainInput,
  STORY_DEFAULTS,
  STORY_RULES,
  storyOptions,
  type Candidate,
  type PlanRequest,
} from "./plan";
import type { Template } from "./solve";
import { coinFor, getWeapon } from "./sources";
import { itemCandidates } from "./candidates";
import { STAT_KEYS } from "@/lib/schemas";

// Island King's route: Ruler's Sword brings ABS Up, Cross Heinder brings Durable.
const route = [
  "long-sword",
  "broad-sword",
  "sax",
  "brave-ark",
  "rulers-sword",
  "cross-heinder",
  "sword-of-zeus",
  "island-king",
];
const wanted = ["poison", "abs-up", "dark", "durable"] as const;
/** A side weapon that carries every wanted ability, so each could come from a sphere. */
const carrier = { abilities: [...wanted] } as unknown as Template;
const candidate = (id: string): Candidate => ({
  state: freshState(getWeapon(id)),
  acquire: { kind: "have" },
});
const request = (over: Partial<PlanRequest> = {}): PlanRequest => ({
  start: freshState(getWeapon(route[0])),
  targetId: "island-king",
  objective: "abs",
  goal: { kind: "max" },
  maxChapter: 8,
  spBonus: 1,
  route,
  progression: STORY_DEFAULTS,
  ...over,
});
const input = (
  req: PlanRequest,
  from = route[0],
  given: { coins?: boolean; carriers?: Template[] } = {},
) =>
  storyChainInput(
    req,
    req.progression!,
    {
      wanted: [...wanted],
      templates: given.carriers ?? [carrier],
      items: [],
      coins: given.coins ? [coinFor("dark")!] : [],
    },
    candidate(from),
    req.route!,
  );
const abilities = (i: ReturnType<typeof input>) => i.sphereAbilities.map((a) => a.ability);

describe("the abilities a story solve must place", () => {
  test("are the wanted ones no weapon on the route brings", () => {
    const whole = input(request());
    expect(abilities(whole)).toEqual(["poison", "dark"]);
    expect(whole.deferAbilities).toBe(false);
  });

  test("are the same in a part: what a later weapon of the route brings needs no sphere", () => {
    // Long Sword to Sax, with Ruler's Sword and Cross Heinder still to come.
    const first = input(
      request({
        route: route.slice(0, 3),
        part: {
          route,
          index: 0,
          stagesBefore: 0,
          stagesTotal: 9,
          spent: { abs: 0, gilda: 0 },
          chapter: 1,
        },
      }),
    );
    expect(abilities(first)).toEqual(["poison", "dark"]);
    // Every part but the last may leave an ability for a later one.
    expect(first.deferAbilities).toBe(true);
  });

  test("come from a coin where no side weapon carries them, when coins are on offer", () => {
    const none = [{ abilities: ["poison"] } as unknown as Template];
    expect(abilities(input(request(), route[0], { carriers: none }))).toEqual(["poison"]);
    expect(abilities(input(request(), route[0], { carriers: none, coins: true }))).toEqual([
      "poison",
      "dark",
    ]);
  });
});

describe("a story plan from a later chapter", () => {
  test("has no stage before it, and the story's pay before it counts as spent", () => {
    const from5 = { ...STORY_DEFAULTS, fromChapter: 5 };
    const whole = input(request());
    const late = input(request({ progression: from5 }));
    expect(Math.min(...whole.progression.stageUnlock)).toBeLessThan(5);
    expect(Math.min(...late.progression.stageUnlock)).toBe(5);
    // Still the whole route, weapon by weapon.
    expect([...new Set(late.chain)]).toEqual(route);
    expect(late.progression.spentAbs).toBe(spentBefore(from5).abs);
    expect(late.progression.spentGilda).toBe(spentBefore(from5).gilda);
    expect(whole.progression.spentAbs).toBeUndefined();
    expect(whole.progression.spentGilda).toBe(0);
  });
});

describe("an ability's coin", () => {
  const coin = coinFor("dark")!;
  const scrap = itemCandidates({ maxChapter: 8 }).find((i) => i.name === "Scrap of Metal")!;
  const chapters = (progression: PlanRequest["progression"]) =>
    storyChainInput(
      request({ progression }),
      progression!,
      { wanted: [...wanted], templates: [carrier], items: [scrap, coin], coins: [coin] },
      candidate(route[0]),
      route,
    ).progression.itemChapter;

  test("is not for sale to a Balanced plan before chapter 4, when gilda is no longer short", () => {
    expect(coin.fromChapter).toBe(2);
    expect(STORY_RULES.coinsFrom).toBe(4);
    // (Other items when they are sold.)
    expect(chapters(STORY_DEFAULTS)).toEqual([scrap.fromChapter ?? 1, 4]);
  });

  test("is there as soon as it is sold for an Earliest plan", () => {
    expect(chapters(storyOptions({ earliestSteps: true }))).toEqual([scrap.fromChapter ?? 1, 2]);
  });
});

describe("the charge for a late ability", () => {
  test("is higher for an Earliest plan, but below ABS Up's and Wealth's", () => {
    // Earliest weapons have next to no SP spare: at the story's charge the other abilities waited a
    // chapter for the stats; at the key abilities' they cost a tenth more ABS and a weaker weapon.
    const earliest = storyOptions({ earliestSteps: true });
    expect(storyOptions().abilityCost).toBe(STORY_RULES.abilityCost);
    expect(earliest.abilityCost).toBeGreaterThan(STORY_RULES.abilityCost);
    expect(earliest.abilityCost).toBeLessThan(STORY_RULES.keyAbilityCost);
    expect(earliest.keyAbilityCost).toBe(STORY_RULES.keyAbilityCost);
  });
});

describe("items straight on a weapon on the way", () => {
  test("cost more than the stat-floor points an everyday item brings", () => {
    // Otherwise a loose item is the cheap way to the floor while a later sphere has room for it:
    // it is for what nothing else can do (a build-up's requirement, the lower floor).
    const most = Math.max(
      ...itemCandidates({ maxChapter: 8 }).map((i) =>
        STAT_KEYS.reduce((n, k) => n + (i.gains[k] ?? 0), 0),
      ),
    );
    expect(most).toBe(2);
    expect(STORY_RULES.mainItemCost).toBeGreaterThan(most * STORY_RULES.statFloorCost);
    expect(STORY_RULES.mainItemCost).toBeLessThan(STORY_RULES.minStatFloorCost);
  });
});
