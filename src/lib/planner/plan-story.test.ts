// A story solve takes its time limit: each of the slow planner tests has a file of its own, so
// that they run side by side (see also plan-warm-start.test.ts and parts.test.ts).
import { describe, expect, test } from "vitest";
import { freshState } from "@/lib/weapons/mechanics";
import { itemCandidates } from "./candidates";
import { planPath, usesAttackItems } from "./plan";
import { getWeapon } from "./sources";

// A solve that finds no plan in its time is tried again with four times as long (a busy machine,
// CI): slow then, but not a failure.
const SLOW = 300_000;

const start = (id: string) => freshState(getWeapon(id));

describe("following the story", () => {
  test(
    "stages get chapters in order, use only what is available by then, and simulate cleanly",
    async () => {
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
      // Items for Attack alone (Power Crystal) only go on the last weapon: never on a weapon
      // before it, nor into any side weapon.
      for (const s of r.plan!.stages.filter((s) => s.weaponId !== r.plan!.stages.at(-1)!.weaponId))
        expect(s.synths.some((u) => u.kind === "item" && u.name === "Power Crystal")).toBe(false);
      for (const s of r.plan!.stages)
        for (const u of s.synths)
          if (u.kind === "sphere") expect(usesAttackItems(u.recipe)).toBe(false);
    },
    SLOW,
  );
});
