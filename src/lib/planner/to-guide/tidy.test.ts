import { describe, expect, test } from "vitest";
import { getWeapon } from "@/lib/planner/sources";
import type { Recipe, SynthUse } from "@/lib/planner/types";
import { STAT_KEYS } from "@/lib/game/weapons/schemas";
import { freshState } from "@/lib/game/weapons/mechanics";
import { deriveBuild } from "../../guide/derive";
import { stateToBuildStart } from "./from-stages";
import { tidySpheres } from "./tidy";
import type { Guide } from "../../guide/types";

const item = (name: string, count: number): SynthUse => ({ kind: "item", name, count });
/** A side weapon bought and levelled to +5 with these items in it. */
const sphere = (weaponId: string, items: SynthUse[]): SynthUse => ({
  kind: "sphere",
  recipe: {
    acquire: { kind: "shop", shop: "A shop", price: 250, chapter: 1 },
    stages: [{ weaponId, levelTo: 5, synths: items }],
  } satisfies Recipe,
});
/** A Long Sword levelled to +10 with these synthed onto it, as a one-step guide. */
const guideWith = (synths: SynthUse[]): Guide => ({
  id: "g-test",
  title: "Test",
  kind: "custom",
  build: stateToBuildStart(freshState(getWeapon("long-sword")), 1, { kind: "have" }),
  steps: [
    {
      id: "long-sword+10",
      title: "Long Sword",
      notes: "",
      chapterId: "2",
      entries: [],
      build: { weaponId: "long-sword", levelTo: 10, synths },
    },
  ],
  createdAt: 0,
  updatedAt: 0,
});
const text = (g: Guide) =>
  (g.steps[0].build!.synths as SynthUse[]).map((s) =>
    s.kind === "item"
      ? `${s.count} ${s.name}`
      : (s.recipe.stages.at(-1)!.synths as SynthUse[])
          .map((x) => (x.kind === "item" ? `${x.count} ${x.name}` : "sphere"))
          .join(", "),
  );

describe("tidySpheres", () => {
  test("a step's copies of one side weapon share their items one material at a time", () => {
    // Two Baselards that are each a bit of everything, and a Gladius that is left alone.
    const before = guideWith([
      sphere("baselard", [item("Scrap of Metal", 8), item("Gunpowder", 3), item("Flour", 1)]),
      sphere("gladius", [item("Rolling Log", 4)]),
      sphere("baselard", [
        item("Scrap of Metal", 9),
        item("Gunpowder", 3),
        item("Glass Material", 1),
      ]),
    ]);
    const after = tidySpheres(before);
    expect(text(after)).toEqual([
      "17 Scrap of Metal",
      "4 Rolling Log",
      "6 Gunpowder, 1 Flour, 1 Glass Material",
    ]);
    // The same items and side weapons, so the same ABS and gilda, in fewer actions (an item is
    // synthed into one side weapon instead of two); the weapon is no weaker for it.
    const [was, now] = [deriveBuild(before), deriveBuild(after)];
    expect(now.errors).toEqual([]);
    expect([now.total.abs, now.total.gilda]).toEqual([was.total.abs, was.total.gilda]);
    expect(now.total.steps).toBeLessThan(was.total.steps);
    for (const k of STAT_KEYS)
      expect(now.final!.stats[k], k).toBeGreaterThanOrEqual(was.final!.stats[k]);
  });

  test("copies are left as they were when gathering their items would pass on less", () => {
    // A Bandit Brassard has 18 Cyclone: with one Bundle of Hay it passes on 12 (60% of 20), so two
    // such copies pass on 24. Both Hay in one copy would pass on 13 and 10.
    const before = guideWith([
      sphere("bandit-brassard", [item("Bundle of Hay", 1)]),
      sphere("bandit-brassard", [item("Bundle of Hay", 1)]),
    ]);
    expect(deriveBuild(before).final!.stats.cy).toBe(24);
    expect(tidySpheres(before)).toBe(before);
  });

  test("a guide without repeated side weapons comes back as it is", () => {
    const g = guideWith([sphere("baselard", [item("Gunpowder", 3)]), item("Flour", 2)]);
    expect(tidySpheres(g)).toBe(g);
  });
});
