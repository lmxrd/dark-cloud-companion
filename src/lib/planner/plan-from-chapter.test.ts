// (A file of its own: see plan-story.test.ts.)
import { describe, expect, test } from "vitest";
import { freshState } from "@/lib/weapons/mechanics";
import { planPath, spentBefore, startByOf, STORY_DEFAULTS } from "./plan";
import { getWeapon } from "./sources";
import { storyTotals } from "./story";

// A solve that finds no plan in its time is tried again with four times as long (a busy machine,
// CI): slow then, but not a failure.
const SLOW = 300_000;

describe("a story plan that starts in a later chapter", () => {
  const from5 = { ...STORY_DEFAULTS, fromChapter: 5 };

  test("has what the story pays from that chapter on, and may get its weapon as late", () => {
    expect(spentBefore(STORY_DEFAULTS)).toEqual({ abs: 0, gilda: 0 });
    const share = 1 + STORY_DEFAULTS.grindShare;
    expect(spentBefore(from5)).toEqual({
      abs: Math.round(storyTotals.abs[4] * share),
      gilda: Math.round(storyTotals.gilda[4] * share),
    });
    expect(startByOf(STORY_DEFAULTS)).toBe(STORY_DEFAULTS.startBy);
    expect(startByOf(from5)).toBe(5);
    expect(startByOf(undefined)).toBeUndefined();
  });

  test(
    "does nothing before it and stays within the story from then on",
    async () => {
      const r = await planPath({
        start: freshState(getWeapon("smash-wrench")),
        optimalStart: true,
        targetId: "smash-wrench",
        objective: "abs",
        goal: { kind: "max" },
        maxChapter: 8,
        spBonus: 1,
        itemPool: "cheap",
        route: ["battle-wrench", "true-battle-wrench", "drill-wrench", "smash-wrench"],
        progression: from5,
        timeLimitSec: 20,
      });
      expect(r.status).toBe("ok");
      expect(r.simulation!.errors).toEqual([]);
      const chapters = r.stageChapters!;
      expect(Math.min(...chapters)).toBeGreaterThanOrEqual(5);
      // By the end of each chapter: no more than the story pays from chapter 5 on, plus the grinding.
      const share = 1 + STORY_DEFAULTS.grindShare;
      const price = r.acquire && r.acquire.kind === "shop" ? r.acquire.price : 0;
      for (let c = 5; c <= 8; c++) {
        const spent = { abs: 0, gilda: price };
        r.simulation!.stages!.forEach((s, j) => {
          if (chapters[j] > c) return;
          spent.abs += s.cost.abs;
          spent.gilda += s.cost.gilda;
        });
        expect(spent.abs, `ABS by chapter ${c}`).toBeLessThanOrEqual(
          (storyTotals.abs[c] - storyTotals.abs[4]) * share + 1,
        );
        expect(spent.gilda, `gilda by chapter ${c}`).toBeLessThanOrEqual(
          (storyTotals.gilda[c] - storyTotals.gilda[4]) * share + 1,
        );
      }
    },
    SLOW,
  );
});
