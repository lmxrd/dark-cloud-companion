import { describe, expect, test } from "vitest";
import { getWeapon } from "@/lib/planner/inputs/sources";
import { freshState } from "@/lib/weapons/mechanics";
import { deriveBuild } from "../../guide/derive";
import { stateToBuildStart } from "./from-stages";
import { dropIdleSteps } from "./idle";
import type { Guide, Step } from "../../guide/types";

const work = (weaponId: string, levelTo: number, id = `${weaponId}+${levelTo}`): Step => ({
  id,
  title: getWeapon(weaponId).name,
  notes: "",
  chapterId: "8",
  entries: [],
  build: { weaponId, levelTo, synths: [] },
});
const up = (weaponId: string): Step => ({
  id: `to-${weaponId}`,
  title: `→ ${getWeapon(weaponId).name}`,
  notes: "",
  chapterId: "8",
  entries: [],
  buildUp: { weaponId },
});
const guide = (steps: Step[]): Guide => ({
  id: "g-test",
  title: "Test",
  kind: "custom",
  // A Battle Wrench with stats for any build-up on the way, so only the steps are under test.
  build: {
    ...stateToBuildStart(freshState(getWeapon("battle-wrench")), 1, { kind: "have" }),
    stats: Object.fromEntries(
      Object.keys(getWeapon("battle-wrench").maxStats).map((k) => [k, 19]),
    ) as Guide["build"] extends infer B ? (B extends { stats: infer S } ? S : never) : never,
  },
  steps,
});
const errorsOf = (g: Guide) => {
  const d = deriveBuild(g);
  return [...d.errors, ...[...d.steps.values()].flatMap((s) => s.errors)];
};

describe("work steps without work", () => {
  // Battle Wrench → True Battle Wrench → Drill Wrench, the middle weapon only passed through.
  const through = guide([
    work("battle-wrench", 4),
    up("true-battle-wrench"),
    work("true-battle-wrench", 0),
    up("drill-wrench"),
    work("drill-wrench", 2),
  ]);

  test("a build-up may follow a build-up: the weapon in between is simply passed through", () => {
    const direct = guide(through.steps.filter((s) => s.id !== "true-battle-wrench+0"));
    expect(errorsOf(direct)).toEqual(errorsOf(through));
    const a = deriveBuild(through);
    const b = deriveBuild(direct);
    expect(b.final).toEqual(a.final);
    expect(b.total).toEqual({ ...a.total, steps: b.total.steps });
    // The second build-up starts from the weapon the first one made.
    expect(b.steps.get("to-drill-wrench")!.nextWeaponId).toBe("drill-wrench");
    expect(b.steps.get("to-drill-wrench")!.stats).toEqual(a.steps.get("to-drill-wrench")!.stats);
  });

  test("are dropped: a weapon passed through, or waiting at the level it has", () => {
    const waiting = guide([
      work("battle-wrench", 4),
      // Nothing more is done on it in this later step.
      work("battle-wrench", 4, "battle-wrench+4-2"),
      up("true-battle-wrench"),
      work("true-battle-wrench", 0),
      up("drill-wrench"),
      work("drill-wrench", 2),
    ]);
    expect(dropIdleSteps(waiting).steps.map((s) => s.id)).toEqual([
      "battle-wrench+4",
      "to-true-battle-wrench",
      "to-drill-wrench",
      "drill-wrench+2",
    ]);
    expect(deriveBuild(dropIdleSteps(waiting)).final).toEqual(deriveBuild(waiting).final);
  });

  test("a step with work stays, and so does the first step", () => {
    const first = guide([
      work("battle-wrench", 0),
      up("true-battle-wrench"),
      work("true-battle-wrench", 3),
    ]);
    expect(dropIdleSteps(first)).toBe(first);
    const busy = guide([
      work("battle-wrench", 4),
      up("true-battle-wrench"),
      work("true-battle-wrench", 1),
    ]);
    expect(dropIdleSteps(busy)).toBe(busy);
  });
});
