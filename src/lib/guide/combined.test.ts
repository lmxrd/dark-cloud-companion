import { describe, expect, test } from "vitest";
import { storyTotals } from "@/lib/planner/story";
import { planVariant, weaponGuides } from "./builtin";
import { combinedPlans, combinedSchedule, type CombinedChapter } from "./combined";
import { deriveBuild } from "./derive";
import { mainWalkthrough } from "./main";
import type { Guide } from "./types";

const plan = (target: string) =>
  weaponGuides.find((g) => g.id.startsWith(`${target}-`) && planVariant(g.id) === "balanced")!;
const five = ["island-king", "love", "grade-zero", "supernova", "flamingo"].map(plan);

/** Each plan's steps in the order the schedule places them. */
const order = (chapters: CombinedChapter[], g: Guide) =>
  chapters.flatMap((c) => c.steps.filter((s) => s.guide === g).map((s) => s.step.id));
describe("a combined plan", () => {
  test("places every step of every plan once, in its plan's order, never before it can be done", () => {
    const chapters = combinedSchedule(five, { buffer: 0 });
    expect(chapters.map((c) => c.chapter)).toEqual([2, 3, 4, 5, 6, 7]);
    for (const g of five) expect(order(chapters, g), g.title).toEqual(g.steps.map((s) => s.id));
    for (const c of chapters)
      for (const s of c.steps) expect(s.from).toBeLessThanOrEqual(c.chapter);
  });

  test("stays within what the story has paid until the last chapter, which takes the rest", () => {
    const chapters = combinedSchedule(five, { buffer: 0 });
    for (const c of chapters.slice(0, -1)) {
      expect(c.spentAbs, `chapter ${c.chapter}`).toBeLessThanOrEqual(storyTotals.abs[c.chapter]);
      expect(c.spentGilda, `chapter ${c.chapter}`).toBeLessThanOrEqual(
        storyTotals.gilda[c.chapter],
      );
      expect([c.grindAbs, c.grindGilda]).toEqual([0, 0]);
    }
    // Five plans cost more than the story pays by chapter 7: the difference is the grinding.
    const last = chapters.at(-1)!;
    const total = five.map((g) => deriveBuild(g).total);
    expect(last.spentGilda).toBe(total.reduce((n, t) => n + t.gilda, 0));
    expect(last.grindAbs).toBe(last.spentAbs - storyTotals.abs[7]);
    expect(last.grindGilda).toBe(last.spentGilda - storyTotals.gilda[7]);
    expect(last.grindGilda).toBeGreaterThan(0);
  });

  test("a grinding buffer brings steps forward", () => {
    const strict = combinedSchedule(five, { buffer: 0 });
    const loose = combinedSchedule(five, { buffer: 0.3 });
    // (The plans take turns, so a single step can land a chapter later; on the whole they come earlier.)
    const lateness = (chapters: CombinedChapter[]) =>
      chapters.reduce((n, c) => n + c.steps.reduce((m, s) => m + (c.chapter - s.from), 0), 0);
    expect(lateness(loose)).toBeLessThan(lateness(strict));
    for (const c of loose.slice(0, -1))
      expect(c.spentAbs).toBeLessThanOrEqual(storyTotals.abs[c.chapter] * 1.3);
    // With room for everything, every step is where its own plan has it.
    const free = combinedSchedule(five, { buffer: 100 });
    for (const c of free) for (const s of c.steps) expect(s.from).toBe(c.chapter);
  });

  test("the weapons keep pace: none is left waiting while another runs ahead", () => {
    const chapters = combinedSchedule(five, { buffer: 0 });
    // By the end of chapter 5 every weapon that starts by chapter 2 has had some of its steps.
    const by5 = chapters.filter((c) => c.chapter <= 5).flatMap((c) => c.steps);
    for (const g of five)
      expect(by5.filter((s) => s.guide === g).length, g.title).toBeGreaterThan(0);
  });

  test("one plan alone is where it was made to be", () => {
    const g = plan("island-king");
    for (const c of combinedSchedule([g], { buffer: 0.3 }))
      for (const s of c.steps) expect(s.from, s.step.id).toBe(c.chapter);
  });

  test("steps still to do are not placed in chapters the player has left; done ones stay", () => {
    const g = plan("island-king");
    const done = new Set(g.steps.slice(0, 2).map((s) => s.id));
    const chapters = combinedSchedule(five, {
      buffer: 0,
      current: 5,
      isDone: (guide, step) => guide === g && done.has(step.id),
    });
    for (const c of chapters)
      for (const s of c.steps) {
        if (s.done) expect(c.chapter).toBe(s.from);
        else expect(c.chapter, `${s.guide.title} ${s.step.id}`).toBeGreaterThanOrEqual(5);
      }
    expect(chapters.find((c) => c.chapter === 2)!.steps.map((s) => s.step.id)).toEqual([...done]);
  });

  test("is made of weapon plans placed on the story only", () => {
    expect(combinedPlans([mainWalkthrough, ...five])).toEqual(five);
    expect(combinedSchedule([mainWalkthrough], { buffer: 0 })).toEqual([]);
  });
});
