import { beforeEach, describe, expect, test } from "vitest";
import type { Recipe, Stage } from "@/lib/planner/types";
import { createProfile, STATE_VERSION } from "@/lib/state/profiles";
import { $profile, $state, setSynthChecked } from "@/lib/state/store";
import { weaponGuides } from "../plans/builtin";
import { deriveBuild } from "./derive";
import { partTicks, synthLines, synthTicks } from "./synths";
import { stepTickId } from "./types";

const sphere = (weaponId: string, levelTo = 5): { kind: "sphere"; recipe: Recipe } => ({
  kind: "sphere",
  recipe: { acquire: { kind: "have" }, stages: [{ weaponId, levelTo, synths: [] }] },
});
const stage = (synths: Stage["synths"]): Stage => ({ weaponId: "main", levelTo: 0, synths });

describe("synth ticks of a work step", () => {
  test("one for the items and one per line of spheres, keyed by what they are", () => {
    const s = stage([
      { kind: "item", name: "Fire Gem", count: 3 },
      sphere("tbw"),
      sphere("tbw"),
      sphere("viper"),
      sphere("tbw", 3),
    ]);
    expect(synthTicks({ id: "g" }, "s", s)).toEqual([
      "g:g:s:synth-items",
      "g:g:s:synth-tbw",
      "g:g:s:synth-viper",
      "g:g:s:synth-tbw-2",
    ]);
  });

  test("in the order the synths are made, a line per run of items", () => {
    const s = stage([
      sphere("tbw"),
      { kind: "item", name: "Fire Gem", count: 3 },
      { kind: "item", name: "Ice Gem", count: 1 },
      sphere("viper"),
      sphere("tbw"),
      { kind: "item", name: "Fire Gem", count: 1 },
    ]);
    expect(synthLines(s).map((l) => [l.kind, l.at])).toEqual([
      ["sphere", [0, 4]],
      ["items", [1, 2]],
      ["sphere", [3]],
      ["items", [5]],
    ]);
    expect(synthTicks({ id: "g" }, "s", s)).toEqual([
      "g:g:s:synth-tbw",
      "g:g:s:synth-items",
      "g:g:s:synth-viper",
      "g:g:s:synth-items-2",
    ]);
  });

  test("none when the step has a single synth: its own tick says it", () => {
    expect(synthTicks({ id: "g" }, "s", stage([sphere("tbw"), sphere("tbw")]))).toEqual([]);
    expect(synthTicks({ id: "g" }, "s", stage([{ kind: "item", name: "Gem", count: 1 }]))).toEqual(
      [],
    );
  });
});

describe("the levelling of a work step", () => {
  test("is a part of its own beside its synths", () => {
    const s = { ...stage([sphere("tbw")]), levelTo: 5 };
    expect(synthTicks({ id: "g" }, "s", s)).toEqual(["g:g:s:synth-tbw"]);
    expect(partTicks({ id: "g" }, "s", s)).toEqual(["g:g:s:synth-level", "g:g:s:synth-tbw"]);
  });

  test("has no tick of its own when the step only levels", () => {
    expect(partTicks({ id: "g" }, "s", { ...stage([]), levelTo: 5 })).toEqual([]);
  });
});

describe("ticking synths", () => {
  const step = stepTickId({ id: "g" }, "s");
  const [a, b] = ["g:g:s:synth-tbw", "g:g:s:synth-viper"];
  const checks = () => $profile.get().checks;
  const use = (ticks: Record<string, true> = {}) => {
    const p = { ...createProfile("p"), checks: ticks };
    $state.set({ version: STATE_VERSION, activeProfile: p.id, profiles: { [p.id]: p } });
  };
  beforeEach(() => use());

  test("the last synth ticks the step", () => {
    setSynthChecked(step, a, [a, b], true);
    expect(checks()).toEqual({ [a]: true });
    setSynthChecked(step, b, [a, b], true);
    expect(checks()).toEqual({ [a]: true, [b]: true, [step]: true });
  });

  test("unticking one synth of a done step keeps the others done", () => {
    use({ [step]: true });
    setSynthChecked(step, a, [a, b], false);
    expect(checks()).toEqual({ [b]: true });
  });
});

describe("the weapon after each synth and at a build-up", () => {
  const plan = weaponGuides.find((g) => g.steps.some((s) => s.buildUp))!;
  const derived = deriveBuild(plan);

  test("a work step's last synth leaves the weapon as the step does", () => {
    for (const s of plan.steps) {
      if (!s.build?.synths.length) continue;
      const d = derived.steps.get(s.id)!;
      expect(d.synths.map((a) => a.at)).toEqual(s.build.synths.map((_, i) => i));
      expect(d.synths.at(-1)!.stats).toEqual(d.stats);
    }
  });

  test("a build-up step names the weapon it builds up from", () => {
    plan.steps.forEach((s, i) => {
      if (!s.buildUp) return;
      const before = plan.steps.slice(0, i).findLast((x) => x.build || x.buildUp);
      const from = before?.build?.weaponId ?? before?.buildUp?.weaponId ?? plan.build!.weaponId;
      expect(derived.steps.get(s.id)!.fromWeaponId).toBe(from);
    });
  });
});
