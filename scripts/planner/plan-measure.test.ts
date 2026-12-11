import { expect, test } from "vitest";
import flamingoRaw from "../../src/lib/guide/fixtures/story-flamingo.json";
import { deriveBuild } from "../../src/lib/guide/derive";
import type { Guide } from "../../src/lib/guide/types";
import { acquireGilda } from "../../src/lib/planner/types";
import { beyondCombos } from "@/lib/game/weapons/damage";
import { measurePlan, STRENGTH_CHAPTERS } from "./plan-measure";
import { plansConfig } from "./plans.config";
import { expandPlans, parsePlansConfig } from "./plans-config";

// Flamingo Balanced, frozen as the old solver once gave it (done in chapter 5).
const flamingo = flamingoRaw as unknown as Guide;
const firstChapter = Number(flamingo.steps.find((s) => s.build)!.chapterId);
const wanted = expandPlans(parsePlansConfig(plansConfig)).find(
  (s) => s.id === "flamingo/balanced",
)!.abilities;

test("a plan's measure is what the simulator derives from its steps", () => {
  const m = measurePlan(flamingo, wanted);
  const d = deriveBuild(flamingo);
  expect(m.errors).toBe(0);
  expect(m.abs).toBe(Math.round(d.total.abs));
  // The start weapon's price is part of the plan's gilda, once.
  expect(m.gilda).toBe(Math.round(d.total.gilda));
  // A bought start weapon's price is counted once too.
  const bought: Guide = {
    ...flamingo,
    build: { ...flamingo.build!, acquire: { kind: "shop", shop: "Test", price: 300, chapter: 1 } },
  };
  const db = deriveBuild(bought);
  const steps = bought.steps.reduce((n, s) => n + (db.steps.get(s.id)?.cost.gilda ?? 0), 0);
  expect(measurePlan(bought, wanted).gilda).toBe(
    Math.round(steps + acquireGilda(bought.build!.acquire)),
  );
  expect(measurePlan(bought, wanted).gilda).toBe(m.gilda + 300);
  expect(m.finish).toBe(5);
  expect(m.effort).toBeGreaterThan(0);
  expect(m.grind).toBeGreaterThanOrEqual(0);
  expect(m.farm).toBeGreaterThanOrEqual(0);
});

test("strength is nothing before the first step, then the held weapon's against the next chapter", () => {
  const { beyond } = measurePlan(flamingo, wanted);
  expect(beyond).toHaveLength(STRENGTH_CHAPTERS.length);
  // Nothing before the plan's first step, something from it on, the finished weapon from chapter 5.
  STRENGTH_CHAPTERS.forEach((c, i) => {
    if (c < firstChapter) expect(beyond[i]).toBeUndefined();
    else expect(beyond[i]).toBeGreaterThanOrEqual(0);
  });
  const d = deriveBuild(flamingo);
  expect(beyond.at(-1)).toBe(beyondCombos(d.final!.weaponId, d.final!.stats, 7));
});

test("every wanted ability has the chapter it is first on the weapon", () => {
  const { abilities } = measurePlan(flamingo, wanted);
  expect(Object.keys(abilities).sort()).toEqual([...wanted].sort());
  for (const c of Object.values(abilities)) {
    expect(c).toBeGreaterThanOrEqual(firstChapter);
    expect(c).toBeLessThanOrEqual(5);
  }
});
