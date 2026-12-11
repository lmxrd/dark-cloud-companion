import { describe, expect, test } from "vitest";
import { STAT_KEYS } from "@/lib/game/weapons/schemas";
import { deriveBuild } from "../../guide/derive";
import flamingoRaw from "../../guide/fixtures/story-flamingo.json";
import lastResortRaw from "../../guide/fixtures/story-last-resort.json";
import { splitStepsEarly } from "./split";
import type { Guide } from "../../guide/types";

// Two story plans frozen as the old solver gave them, before splitting: one work step per weapon (and
// chapter). Flamingo Balanced has work that fits earlier on the same weapon; in Last Resort
// Balanced a Grenade Launcher sphere is ready while the Trumpet Gun is still held.
const flamingo = flamingoRaw as unknown as Guide;
const lastResort = lastResortRaw as unknown as Guide;
const story = {};
const chapter = (id?: string) => Number(id ?? 8);
const spheresOn = (g: Guide) => {
  const n = new Map<string, number>();
  for (const s of g.steps)
    if (s.build)
      n.set(
        s.build.weaponId,
        (n.get(s.build.weaponId) ?? 0) + s.build.synths.filter((u) => u.kind === "sphere").length,
      );
  return n;
};

describe("splitting work steps by chapter", () => {
  test.each([
    ["Flamingo", flamingo],
    ["Last Resort", lastResort],
  ])("keeps %s valid, as strong, as costly and in chapter order", (_, guide) => {
    const before = deriveBuild(guide);
    expect(before.errors).toEqual([]);
    const out = splitStepsEarly(guide, story);
    const after = deriveBuild(out);
    expect(after.errors).toEqual([]);
    for (const s of after.steps.values()) expect(s.errors).toEqual([]);
    expect(after.final?.weaponId).toBe(before.final?.weaponId);
    for (const k of STAT_KEYS) expect(after.final!.stats[k]).toBe(before.final!.stats[k]);
    expect(Math.round(after.total.abs)).toBe(Math.round(before.total.abs));
    expect(after.total.gilda).toBe(before.total.gilda);
    const chapters = out.steps.map((s) => chapter(s.chapterId));
    expect(chapters).toEqual([...chapters].sort((a, b) => a - b));
  });

  test("work that fits earlier moves into an earlier step on the same weapon", () => {
    const out = splitStepsEarly(flamingo, story);
    const ids = new Set(flamingo.steps.map((s) => s.id));
    const added = out.steps.flatMap((s, i) => (ids.has(s.id) ? [] : [i]));
    expect(added).toHaveLength(2);
    for (const i of added) {
      // Between the build-up into its weapon and the rest of that weapon's work, a chapter earlier.
      const [s, next] = [out.steps[i], out.steps[i + 1]];
      expect(next.build?.weaponId).toBe(s.build?.weaponId);
      expect(chapter(s.chapterId)).toBeLessThan(chapter(next.chapterId));
    }
  });

  test("a sphere ready earlier moves onto the weapon held then", () => {
    // (With the Trumpet Gun's work in chapter 3: in chapter 2 the old solver's plan spends more
    // than the story pays already, so nothing more can go there.)
    const later: Guide = {
      ...lastResort,
      steps: lastResort.steps.map((s) =>
        s.id === "trumpet-gun+4" || s.id === "to-grenade-launcher" ? { ...s, chapterId: "3" } : s,
      ),
    };
    const out = splitStepsEarly(later, story);
    const on = (g: Guide, w: string) =>
      g.steps
        .filter((x) => x.build?.weaponId === w)
        .flatMap((x) => x.build!.synths)
        .flatMap((u) => (u.kind === "sphere" ? [u.recipe.stages.at(-1)!.weaponId] : []));
    // The Grenade Launcher's True Battle Wrench is ready while the Trumpet Gun is held.
    expect(on(out, "grenade-launcher")).toHaveLength(on(later, "grenade-launcher").length - 1);
    expect(on(later, "trumpet-gun")).not.toContain("true-battle-wrench");
    expect(on(out, "trumpet-gun")).toContain("true-battle-wrench");
    // No sphere is lost or added.
    const all = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
    expect(all(spheresOn(out))).toBe(all(spheresOn(later)));
  });

  test("a plan that starts in a later chapter gets no step before it", () => {
    // From the beginning both plans get steps in chapters before 5; from chapter 5, none new.
    for (const g of [flamingo, lastResort]) {
      const ids = new Set(g.steps.map((s) => s.id));
      const added = (out: Guide) => out.steps.filter((s) => !ids.has(s.id));
      expect(added(splitStepsEarly(g, story)).some((s) => chapter(s.chapterId) < 5)).toBe(true);
      const late = splitStepsEarly(g, { ...story, fromChapter: 5 });
      for (const s of added(late)) expect(chapter(s.chapterId), s.id).toBeGreaterThanOrEqual(5);
      const d = deriveBuild(late);
      expect([...d.errors, ...[...d.steps.values()].flatMap((s) => s.errors)]).toEqual([]);
    }
  });
});
