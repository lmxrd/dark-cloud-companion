import { describe, expect, test } from "vitest";
import { storyTotals } from "@/lib/planner/story/story";
import { planVariant, weaponGuides } from "../builtin";
import { deriveBuild } from "../../guide/derive";
import { isStoryPlan, plansLoad } from "./load";
import { mainWalkthrough } from "../../guide/main";

const plan = (target: string, variant: string) =>
  weaponGuides.find((g) => g.id.startsWith(`${target}-`) && planVariant(g.id) === variant)!;
const share = (need: number, story: number) => need / story;

describe("the load of the plans followed", () => {
  test("the story pays more by the end of every chapter", () => {
    for (let c = 2; c <= 8; c++) {
      expect(storyTotals.abs[c]).toBeGreaterThan(storyTotals.abs[c - 1]);
      expect(storyTotals.gilda[c]).toBeGreaterThan(storyTotals.gilda[c - 1]);
    }
  });

  test("a plan's load runs from its first chapter to the end and adds up to its cost", () => {
    const g = plan("island-king", "balanced");
    const rows = plansLoad([g]);
    expect(rows.map((r) => r.chapter)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    const total = deriveBuild(g).total;
    // The last row is the whole plan, the start weapon's price included.
    expect(rows.at(-1)).toMatchObject({ abs: Math.round(total.abs), gilda: total.gilda });
    expect(rows.at(-1)!.storyAbs).toBe(storyTotals.abs[8]);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].abs).toBeGreaterThanOrEqual(rows[i - 1].abs);
      expect(rows[i].gilda).toBeGreaterThanOrEqual(rows[i - 1].gilda);
    }
  });

  test("one Balanced plan stays near what the story pays; five together don't", () => {
    const one = plansLoad([plan("island-king", "balanced")]);
    for (const r of one)
      expect(share(r.abs, r.storyAbs), `chapter ${r.chapter}`).toBeLessThan(1.35);
    const five = plansLoad(
      ["island-king", "love", "grade-zero", "supernova", "flamingo"].map((t) =>
        plan(t, "balanced"),
      ),
    );
    const ch2 = five.find((r) => r.chapter === 2)!;
    expect(share(ch2.abs, ch2.storyAbs)).toBeGreaterThan(3);
    expect(share(ch2.gilda, ch2.storyGilda)).toBeGreaterThan(3);
    // Together they cost what they cost apart.
    const apart = ["island-king", "love", "grade-zero", "supernova", "flamingo"]
      .map((t) => deriveBuild(plan(t, "balanced")).total)
      .reduce((n, c) => ({ abs: n.abs + c.abs, gilda: n.gilda + c.gilda }), { abs: 0, gilda: 0 });
    expect(five.at(-1)!.gilda).toBe(apart.gilda);
    expect(Math.abs(five.at(-1)!.abs - apart.abs)).toBeLessThanOrEqual(1);
  });

  test("only weapon plans placed on the story count", () => {
    expect(isStoryPlan(mainWalkthrough)).toBe(false);
    expect(plansLoad([mainWalkthrough])).toEqual([]);
    expect(plansLoad([])).toEqual([]);
    // A build without chapters (the planner without "Follow the story") is no story plan.
    const g = plan("island-king", "balanced");
    const loose = { ...g, steps: g.steps.map(({ chapterId: _c, ...s }) => s) };
    expect(isStoryPlan(loose)).toBe(false);
    expect(isStoryPlan(g)).toBe(true);
  });
});
