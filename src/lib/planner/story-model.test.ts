// The story rules as the MILP encodes them: built without solving, so each test reads the rows and
// objective coefficients a rule adds (names as in solve.ts) and checks they say what the rule says.
import { describe, expect, test } from "vitest";
import { freshState } from "@/lib/weapons/mechanics";
import { allyBonus, coinFor, getWeapon, synthSources } from "./sources";
import { buildModel, type Progression, type SolveInput } from "./solve";
import { STAT_KEYS } from "@/lib/schemas";

/** solve.ts's objective scale: every coefficient is SCALE times its value in ABS units. */
const SCALE = 1000;
const items = synthSources.filter((s) => s.name === "Scrap of Metal" || s.name === "Bolt");
const start = freshState(getWeapon("battle-wrench"));
const flat = (n: number) => Array.from({ length: 9 }, () => n);

function model(progression: Partial<Progression> = {}, extra: Partial<SolveInput> = {}) {
  return buildModel({
    start,
    chain: ["battle-wrench", "drill-wrench"],
    objective: "abs",
    spBonus: 1,
    items,
    templates: [],
    maxLevel: 10,
    progression: {
      stageUnlock: [1],
      storyAbs: flat(100000),
      storyGilda: flat(100000),
      grindAbs: flat(0),
      grindGilda: flat(0),
      spentGilda: 0,
      delayCost: 0,
      itemChapter: items.map(() => 1),
      ...progression,
    },
    ...extra,
  }).model;
}
const rowOf = (m: ReturnType<typeof model>, name: string) => m.rows.find((r) => r.name === name);

describe("stats lost to caps (lostStatCost)", () => {
  test("each stat but At is exact, the points lost carry the cost", () => {
    const m = model({ lostStatCost: 5 });
    for (const k of STAT_KEYS) {
      const r = rowOf(m, `cSt0_${k}`)!;
      if (k === "at") {
        expect(r.min).toBeUndefined();
        expect(r.coeffs.has(`vW0_${k}`)).toBe(false);
      } else {
        expect(r.min).toBe(r.max);
        expect(r.coeffs.get(`vW0_${k}`)).toBe(1);
        expect(m.objective.get(`vW0_${k}`)).toBe(SCALE * 5);
      }
    }
  });

  test("without it, a stat may simply fall short of what was brought", () => {
    const m = model();
    expect(rowOf(m, "cSt0_fl")!.min).toBeUndefined();
    expect([...m.objective.keys()].some((v) => v.startsWith("vW"))).toBe(false);
  });
});

describe("stats held early (earlyStatBonus)", () => {
  test("a point gained in chapter c earns the bonus for every chapter to the end", () => {
    const m = model({ earlyStatBonus: 2, stageUnlock: [3] });
    // The stage can go in any chapter from 3 on: earlier is worth more.
    for (const c of [3, 4, 5, 6, 7, 8])
      expect(m.objective.get(`vU0_${c}`)).toBe(-SCALE * 2 * (9 - c));
    expect(m.objective.has("vU0_2")).toBe(false);
    // Points a stage loses overall are charged at its earliest chapter's full weight.
    expect(m.objective.get("vN0")).toBe(SCALE * 2 * (9 - 3));
  });

  test("a plan that must finish early counts to its own last chapter", () => {
    const m = model({ earlyStatBonus: 2, stageUnlock: [2], lastChapter: 5 });
    expect(m.objective.get("vU0_2")).toBe(-SCALE * 2 * (6 - 2));
    expect(m.objective.has("vU0_6")).toBe(false);
  });

  test("a chapter's reward needs the stage to be in that chapter", () => {
    const m = model({ earlyStatBonus: 2, stageUnlock: [3] });
    const w = getWeapon("battle-wrench");
    const most = STAT_KEYS.reduce((n, k) => n + w.maxStats[k], 0);
    const r = rowOf(m, "cGainZ0_4")!;
    expect(r.max).toBe(0);
    expect(r.coeffs.get("vU0_4")).toBe(1);
    expect(r.coeffs.get("vZ0_4")).toBe(-most);
  });
});

describe("tight bounds", () => {
  test("no stage can synth more than the SP its weapon can ever have", () => {
    const m = model();
    const w = getWeapon("battle-wrench");
    // Every level up to the cap pays its SP (plus the ally bonus); the start's own SP come first.
    const spCap = start.sp + (w.spPerLevel + allyBonus(w, 1)) * (10 - start.level);
    items.forEach((_, i) => expect(m.upper!.get(`vX0_${i}`)).toBe(Math.floor(spCap)));
  });

  test("a chapter's ABS gate is no wider than the stage could spend", () => {
    const m = model({ absWeights: flat(1), stageUnlock: [1] });
    // B[j][c] ≤ min(story ABS by c, all the ABS the stage could spend) · Z[j][c].
    const gate = rowOf(m, "cEffZ0_1")!;
    const bound = -gate.coeffs.get("vZ0_1")!;
    expect(bound).toBeGreaterThan(0);
    expect(bound).toBeLessThan(100000);
  });
});

describe("early abilities", () => {
  // Two weapons to work on (stages unlocking in chapters 2 and 4) and a sphere that brings Poison
  // and can first be made in chapter 3.
  const poison = {
    id: "bone-rapier+5:empty",
    recipe: { acquire: { kind: "have" as const }, stages: [] },
    weaponId: "bone-rapier",
    level: 5,
    gains: {},
    abs: 500,
    gilda: 500,
    chapter: 3,
    abilities: ["poison" as const],
  };
  const m = model(
    { stageUnlock: [2, 4], earlyAbilityCosts: { poison: 5000 } },
    {
      chain: ["battle-wrench", "drill-wrench", "smash-wrench"],
      templates: [poison],
      sphereAbilities: [{ ability: "poison", fromStage: 0, count: 1 }],
    },
  );

  test("the chapter of an ability's first sphere carries its cost", () => {
    expect(m.objective.get("vC_poison")).toBe(SCALE * 5000);
    const one = rowOf(m, "cFirst_poison")!;
    expect([one.min, one.max]).toEqual([1, 1]);
    expect([...one.coeffs.keys()].sort()).toEqual(["vF_poison_0", "vF_poison_1"]);
  });

  test("the relaxation sees that it comes no earlier than its sphere exists or its stage unlocks", () => {
    // C ≥ 3·F[0] + 4·F[1]: stage 0 unlocks in chapter 2 but the sphere only exists from 3.
    const lo = rowOf(m, "cFirstLo_poison")!;
    expect(lo.min).toBe(0);
    expect(lo.coeffs.get("vC_poison")).toBe(1);
    expect(lo.coeffs.get("vF_poison_0")).toBe(-3);
    expect(lo.coeffs.get("vF_poison_1")).toBe(-4);
  });
});

describe("ability coins", () => {
  // The Dark Coin (sold from chapter 2) next to the two stat items, and a side weapon that
  // carries Dark and can first be made in chapter 5.
  const coin = coinFor("dark")!;
  const withCoin = [...items, coin];
  const c = withCoin.length - 1;
  const soulBreaker = {
    id: "soul-breaker+5:empty",
    recipe: { acquire: { kind: "have" as const }, stages: [] },
    weaponId: "soul-breaker",
    level: 5,
    gains: {},
    abs: 800,
    gilda: 300,
    chapter: 5,
    abilities: ["dark" as const],
  };
  const chain = ["battle-wrench", "drill-wrench", "smash-wrench"];
  const coins = (wanted: SolveInput["sphereAbilities"], progression: Partial<Progression> = {}) =>
    model(
      {
        stageUnlock: [2, 4],
        itemChapter: withCoin.map((it) => it.fromChapter ?? 1),
        ...progression,
      },
      { chain, items: withCoin, templates: [soulBreaker], sphereAbilities: wanted },
    );

  test("a coin counts like a sphere that carries the ability, one per ability wanted", () => {
    const m = coins([{ ability: "dark", fromStage: 0, count: 1 }]);
    const row = rowOf(m, "cAbility_dark")!;
    expect(row.min).toBe(1);
    for (const j of [0, 1]) {
      expect(row.coeffs.get(`vX${j}_${c}`)).toBe(1);
      expect(row.coeffs.get(`vY${j}_0`)).toBe(1);
      expect(m.upper!.get(`vX${j}_${c}`)).toBe(1);
      // It takes one SP and costs its price, and brings no stats.
      expect(rowOf(m, `cSp${j}`)!.coeffs.get(`vX${j}_${c}`)).toBe(-1);
      expect(m.objective.get(`vX${j}_${c}`)).toBe(coin.price);
      for (const k of STAT_KEYS)
        expect(rowOf(m, `cSt${j}_${k}`)!.coeffs.has(`vX${j}_${c}`)).toBe(false);
    }
  });

  test("two where the first only cancels the opposite, and none before a build-up that would cancel it", () => {
    const m = coins([{ ability: "dark", fromStage: 1, count: 2 }]);
    expect(rowOf(m, "cAbility_dark")!.min).toBe(2);
    expect(m.upper!.get(`vX0_${c}`)).toBe(0);
    expect(m.upper!.get(`vX1_${c}`)).toBe(2);
    expect(rowOf(m, "cAbility_dark")!.coeffs.has(`vX0_${c}`)).toBe(false);
  });

  test("a coin of an ability that isn't wanted here is never bought", () => {
    const m = coins([]);
    for (const j of [0, 1]) expect(m.upper!.get(`vX${j}_${c}`)).toBe(0);
  });

  test("it can be the ability's first source, from the chapter it is sold in", () => {
    const m = coins([{ ability: "dark", fromStage: 0, count: 1 }], {
      earlyAbilityCosts: { dark: 5000 },
    });
    // C ≥ 2·F[0] + 4·F[1]: the coin is sold from chapter 2, the side weapon exists from 5.
    const lo = rowOf(m, "cFirstLo_dark")!;
    expect(lo.coeffs.get("vF_dark_0")).toBe(-2);
    expect(lo.coeffs.get("vF_dark_1")).toBe(-4);
    for (const j of [0, 1]) {
      const has = rowOf(m, `cFirstHas_dark_${j}`)!;
      expect(has.coeffs.get(`vX${j}_${c}`)).toBe(-1);
      expect(has.coeffs.get(`vY${j}_0`)).toBe(-1);
    }
  });

  test("the cost of items straight on the main weapon is for stat items, not for a coin", () => {
    const m = coins([{ ability: "dark", fromStage: 0, count: 1 }], { mainItemCost: 1000 });
    expect(m.objective.get(`vX0_${c}`)).toBe(coin.price);
    expect(m.objective.get("vX0_0")).toBeGreaterThanOrEqual(SCALE * 1000);
  });
});

describe("shells", () => {
  const scrap = synthSources.filter((x) => x.name === "Scrap of Metal");
  const stats = Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Record<
    (typeof STAT_KEYS)[number],
    number
  >;
  const shell = (maxLi: number) => ({
    id: "wrench+5:empty",
    recipe: { acquire: { kind: "have" as const }, stages: [] },
    weaponId: "true-battle-wrench",
    level: 5,
    gains: {},
    abs: 500,
    gilda: 200,
    chapter: 1,
    shell: { sp: 33, stats, maxStats: { ...stats, li: maxLi } },
  });
  const capOf = (maxLi: number) =>
    -rowOf(
      model({ itemChapter: [1] }, { items: scrap, templates: [shell(maxLi)] }),
      "cShCap0_0_li",
    )!.coeffs.get("vY0_0")!;

  test("a copy's room under a stat cap is counted in whole items", () => {
    // Scrap of Metal adds 2 Lightning: a cap of 19 holds 9 of them (18 points), not 9.5. Counted
    // over two copies together, 19 points each would allow 19 items where the copies hold 18.
    expect(capOf(19)).toBe(18);
    expect(capOf(20)).toBe(20);
  });
});

describe("spheres as work", () => {
  const sphere = {
    id: "baselard+5",
    recipe: { acquire: { kind: "have" as const }, stages: [] },
    weaponId: "baselard",
    level: 5,
    gains: { fl: 6 },
    abs: 500,
    gilda: 250,
    chapter: 1,
  };
  const three = {
    chain: ["battle-wrench", "true-battle-wrench", "drill-wrench"],
    templates: [sphere],
    finalLevel: 0,
  };

  test("every sphere costs sphereCost on top of its ABS", () => {
    const plain = model({ stageUnlock: [1, 1, 1] }, three);
    const costed = model({ stageUnlock: [1, 1, 1], sphereCost: 500 }, three);
    for (const j of [0, 1, 2])
      expect(costed.objective.get(`vY${j}_0`)! - plain.objective.get(`vY${j}_0`)!).toBe(
        SCALE * 500,
      );
  });

  test("a stage on the way takes at most maxSpheresPerStage; the last weapon has no cap", () => {
    const m = model({ stageUnlock: [1, 1, 1], maxSpheresPerStage: 3 }, three);
    for (const j of [0, 1]) {
      const cap = rowOf(m, `cMaxSph${j}`)!;
      expect(cap.max).toBe(3);
      expect(cap.coeffs.get(`vY${j}_0`)).toBe(1);
    }
    expect(rowOf(m, "cMaxSph2")).toBeUndefined();
  });
});

describe("the stat floor", () => {
  test("with floorWithinNext a weapon is asked for no more than the next one holds", () => {
    // Sun Armlet holds 170 Cyclone, Mobius Bangle 150: the build-up would cut the 20 between.
    const armlets = {
      start: freshState(getWeapon("sun-armlet")),
      chain: ["sun-armlet", "mobius-bangle"],
      finalLevel: 0,
    };
    const floor = { stageUnlock: [1, 1], statFloor: 1, statFloorCost: 2000 };
    const own = model(floor, armlets);
    const within = model({ ...floor, floorWithinNext: true }, armlets);
    expect(rowOf(own, "cFloor0_cy")!.min).toBe(170);
    expect(rowOf(within, "cFloor0_cy")!.min).toBe(150);
    expect(within.objective.get("vS0_cy")).toBe(SCALE * 2000);
    // Every other stat, and the last weapon, at the weapon's own maximum either way.
    const sun = getWeapon("sun-armlet").maxStats;
    const mobius = getWeapon("mobius-bangle").maxStats;
    for (const k of STAT_KEYS) {
      if (k !== "cy" && sun[k] > 0) expect(rowOf(within, `cFloor0_${k}`)!.min).toBe(sun[k]);
      if (mobius[k] > 0) expect(rowOf(within, `cFloor1_${k}`)!.min).toBe(mobius[k]);
    }
  });
});

describe("gilda by chapter (gildaWeights)", () => {
  test("a stage's gilda counts at the weight of the chapter it is placed in", () => {
    const weights = [0, 4, 3, 2, 1, 1, 1, 1, 1];
    const m = model({ stageUnlock: [2], gildaWeights: weights });
    // H[0][c] carries the stage's gilda in chapter c: Σ H = what its items cost.
    const sum = rowOf(m, "cGildaAt0")!;
    expect([sum.min, sum.max]).toEqual([0, 0]);
    items.forEach((it, i) => expect(sum.coeffs.get(`vX0_${i}`)).toBe(-(it.price ?? 0)));
    for (const c of [2, 3, 8]) {
      expect(sum.coeffs.get(`vH0_${c}`)).toBe(1);
      expect(m.objective.get(`vH0_${c}`)).toBe(SCALE * weights[c]);
      // … and only in the chapter the stage is in.
      const gate = rowOf(m, `cGildaZ0_${c}`)!;
      expect(gate.max).toBe(0);
      expect(gate.coeffs.get(`vZ0_${c}`)).toBeLessThan(0);
    }
    expect(m.objective.has("vH0_1")).toBe(false);
  });
});

describe("a part of a plan solved in parts", () => {
  test("what the parts before spent comes off the story's ABS", () => {
    expect(rowOf(model(), "cStoryAbs0")!.max).toBe(0);
    expect(rowOf(model({ spentAbs: 4000 }), "cStoryAbs0")!.max).toBe(-4000);
  });

  test("the delay is spread over the whole plan's stages, not the part's", () => {
    const whole = model({ delayCost: 20000 });
    const part = model({
      delayCost: 20000,
      window: { weaponsBefore: 2, weaponsTotal: 8, stagesBefore: 3, stagesTotal: 10 },
    });
    // This part has one stage; the whole plan ten.
    expect(whole.objective.get("vZ0_3")).toBe(SCALE * 20000 * 3);
    expect(part.objective.get("vZ0_3")).toBe((SCALE * 20000 * 3) / 10);
  });

  test("an ability may be left for a later part, at a fixed charge", () => {
    const poison = {
      id: "bone-rapier+5:empty",
      recipe: { acquire: { kind: "have" as const }, stages: [] },
      weaponId: "bone-rapier",
      level: 5,
      gains: {},
      abs: 500,
      gilda: 500,
      chapter: 3,
      abilities: ["poison" as const],
    };
    const m = model(
      { stageUnlock: [2, 4], earlyAbilityCosts: { poison: 5000 } },
      {
        chain: ["battle-wrench", "drill-wrench", "smash-wrench"],
        templates: [poison],
        sphereAbilities: [{ ability: "poison", fromStage: 0, count: 1 }],
        deferAbilities: true,
      },
    );
    // Either a first sphere in one of the stages, or left for later…
    expect([...rowOf(m, "cFirst_poison")!.coeffs.keys()].sort()).toEqual([
      "vD_poison",
      "vF_poison_0",
      "vF_poison_1",
    ]);
    expect(rowOf(m, "cAbility_poison")!.coeffs.get("vD_poison")).toBe(1);
    // … which is charged as the chapter after the earliest the part can end (its last stage
    // unlocks in 4), whatever chapter it really ends in: ending sooner must not make waiting cheaper.
    expect(rowOf(m, "cFirstLo_poison")!.coeffs.get("vD_poison")).toBe(-5);
  });
});
