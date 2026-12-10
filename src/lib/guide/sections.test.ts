import { describe, expect, test } from "vitest";
import { acquisitionOptions, getWeapon } from "@/lib/planner/sources";
import type { Recipe } from "@/lib/planner/types";
import { freshState } from "@/lib/weapons/mechanics";
import { stateToBuildStart } from "./fromStages";
import { placeOnSections } from "./sections";
import { splitWithinChapters } from "./split";
import { deriveBuild, problems } from "./derive";
import type { Guide, Step } from "./types";

const viper: Recipe = {
  acquire: acquisitionOptions("dark-viper").find((a) => a.kind === "invent")!,
  stages: [{ weaponId: "dark-viper", levelTo: 0, synths: [] }],
};
const step = (id: string, chapterId: string, sectionId?: string, recipe?: Recipe): Step => ({
  id,
  title: id,
  notes: "",
  chapterId,
  ...(sectionId ? { sectionId } : {}),
  entries: [],
  build: {
    weaponId: "sax",
    levelTo: 0,
    synths: recipe ? [{ kind: "sphere", recipe }] : [],
  },
});
const guide = (steps: Step[]): Guide => ({
  id: "g-test",
  title: "Test",
  kind: "custom",
  build: stateToBuildStart(freshState(getWeapon("sax")), 1, { kind: "have" }),
  steps,
});

describe("steps placed where in their chapter what they use can be had", () => {
  test("a step with a Dark Viper sphere waits for the Puppet Shingala photo, and the steps after it", () => {
    const g = guide([
      step("early", "4", "arriving-in-veniccio"),
      step("viper", "4", "arriving-in-veniccio", viper),
      step("after", "4"),
      step("next", "5", "rebuilding-heim-rada"),
    ]);
    expect(placeOnSections(g).steps.map((s) => s.sectionId)).toEqual([
      "arriving-in-veniccio",
      "puppet-shingala",
      "puppet-shingala",
      "rebuilding-heim-rada",
    ]);
  });

  test("a side weapon made ahead of time is placed with its prepare step, not where it is synthed", () => {
    const g = guide([
      step("early", "4", "arriving-in-veniccio"),
      {
        ...step("viper", "4", "arriving-in-veniccio"),
        build: {
          weaponId: "sax",
          levelTo: 0,
          synths: [{ kind: "sphere", recipe: viper, prepared: true }],
        },
      },
    ]);
    expect(placeOnSections(g)).toBe(g);
  });

  test("guides without sections are left as they are", () => {
    const g = guide([step("viper", "4", undefined, viper)]);
    expect(placeOnSections(g)).toBe(g);
  });
});

describe("a step split within its chapter", () => {
  const invented = (w: string): Recipe => ({
    acquire: acquisitionOptions(w).find((a) => a.kind === "invent")!,
    stages: [{ weaponId: w, levelTo: 5, synths: [] }],
  });
  test("a Cubic Hammer sphere is synthed after Bat Den, not with the Dark Viper after Puppet Shingala", () => {
    const g: Guide = {
      ...guide([
        step("start", "4", "arriving-in-veniccio"),
        {
          ...step("both", "4", "puppet-shingala"),
          build: {
            weaponId: "sax",
            levelTo: 2,
            synths: [
              { kind: "sphere", recipe: invented("cubic-hammer") },
              { kind: "sphere", recipe: invented("dark-viper") },
            ],
          },
        },
      ]),
      build: stateToBuildStart({ ...freshState(getWeapon("sax")), sp: 30 }, 1, { kind: "have" }),
    };
    expect(problems(deriveBuild(g))).toBe(0);
    const split = splitWithinChapters(g, { absGrindShare: 0.3, gildaGrindShare: 0.3 });
    expect(problems(deriveBuild(split))).toBe(0);
    expect(
      split.steps.map((s) => [
        s.sectionId,
        s.build!.synths.map((u) => (u.kind === "sphere" ? u.recipe.stages[0].weaponId : u.name)),
      ]),
    ).toEqual([
      ["arriving-in-veniccio", []],
      ["bat-den", ["cubic-hammer"]],
      ["puppet-shingala", ["dark-viper"]],
    ]);
  });
});
