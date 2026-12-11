// Started plans: a built-in plan is copied into the profile when started, and profiles saved by the
// first release (plans followed in place) get a copy of each plan they were using.
import { describe, expect, test } from "vitest";
import { RETIRED_PLANS } from "./retired";
import { planVersion as hashOf } from "../../../../integrations/plans.ts";
import { createProfile, loadState, STATE_VERSION, type Profile } from "../../state/profiles";
import { readProfileImport } from "../../state/store";
import { adoptPlans, foreignGuideIds } from "./adopt";
import {
  cataloguePlan,
  isCataloguePlan,
  newerPlan,
  planVersion,
  weaponGuides,
} from "../../plans/builtin";
import { mainWalkthrough } from "../main";
import { freeTitle, startedCopy } from "../edit/ops";
import releasedJson from "../../../../data/generated/released-plans.json";
import { releasedPlan, releasedPlans } from "./released";
import { derivedFor } from "../view/use-derived";
import { stepTickId } from "../types";

const plan = weaponGuides[0];

describe("starting a plan", () => {
  test("makes a guide of the user's own that remembers the plan and its version", () => {
    const copy = startedCopy(plan, planVersion(plan.id)!, []);
    expect(copy.id).not.toBe(plan.id);
    expect(copy.kind).toBe("custom");
    expect(copy.title).toBe(plan.title);
    expect(copy.from).toEqual({ id: plan.id, version: planVersion(plan.id) });
    expect(copy.steps).toEqual(plan.steps);
    // A copy of today's version has nothing newer.
    expect(newerPlan(copy)).toBeUndefined();
  });

  test("a second copy gets a number in its title", () => {
    const first = startedCopy(plan, "v", []);
    const second = startedCopy(plan, "v", [first]);
    const third = startedCopy(plan, "v", [first, second]);
    expect([second.title, third.title]).toEqual([`${plan.title} (2)`, `${plan.title} (3)`]);
    expect(freeTitle("A", ["B"])).toBe("A");
  });

  test("a copy of another version of the plan has a newer one, the plan itself", () => {
    const copy = startedCopy(plan, "an-older-version", []);
    expect(newerPlan(copy)).toBe(plan);
    // Guides that were never a plan, and copies of plans no longer built in, have none.
    expect(newerPlan({ ...copy, from: undefined })).toBeUndefined();
    expect(newerPlan({ ...copy, from: { id: "gone-000000", version: "v" } })).toBeUndefined();
  });

  test("only the weapon plans are started; the walkthrough is followed as it is", () => {
    expect(weaponGuides.every(isCataloguePlan)).toBe(true);
    expect(isCataloguePlan(mainWalkthrough)).toBe(false);
    expect(cataloguePlan(mainWalkthrough.id)).toBeUndefined();
    expect(cataloguePlan(plan.id)).toEqual({ guide: plan, version: planVersion(plan.id) });
  });

  test("a copy is stored and read back with its origin", () => {
    const p = createProfile("p");
    const copy = startedCopy(plan, "v1", []);
    const state = {
      version: STATE_VERSION,
      activeProfile: p.id,
      profiles: { [p.id]: { ...p, guides: [copy], activeGuides: ["main", copy.id] } },
    };
    const read = loadState(JSON.stringify(state));
    expect(read.problem).toBeUndefined();
    expect(read.state.profiles[p.id].guides[0].from).toEqual({ id: plan.id, version: "v1" });
  });
});

describe("the released plans", () => {
  test("are the 33 plans of the first release, each still a built-in plan or retired", () => {
    expect(releasedPlans).toHaveLength(33);
    // A retired plan (the Earliest plans) is copied from its released content all the same.
    for (const g of releasedPlans)
      if (!RETIRED_PLANS[g.id]) expect(cataloguePlan(g.id), g.id).toBeDefined();
    for (const [id, to] of Object.entries(RETIRED_PLANS)) {
      expect(releasedPlan(id), id).toBeDefined();
      expect(cataloguePlan(id), id).toBeUndefined();
      expect(cataloguePlan(to), to).toBeDefined();
    }
  });

  test("carry the version of their own content, and simulate without errors", () => {
    for (const g of releasedPlans) {
      // As released: the guides saved then (durability beside the stats), not as read today.
      const raw = releasedJson.guides.find((x) => x.id === g.id);
      expect(releasedPlan(g.id)!.version, g.id).toBe(hashOf(raw));
      const d = derivedFor(g);
      expect([...d.errors, ...[...d.steps.values()].flatMap((s) => s.errors)], g.id).toEqual([]);
    }
  });

  test("today's built-in plans have the version of their content too", () => {
    for (const g of weaponGuides) expect(planVersion(g.id), g.id).toBe(hashOf(g));
  });
});

/** A profile as the first release saved it: a built-in plan followed in place. */
function releasedProfile(): { profile: Profile; planId: string; stepIds: string[] } {
  const released = releasedPlans.find((g) => g.id.startsWith("island-king-"))!;
  const untouched = releasedPlans.find((g) => g.id.startsWith("grade-zero-"))!;
  const stepIds = released.steps.slice(0, 3).map((s) => s.id);
  const p = createProfile("Playthrough 1");
  const profile: Profile = {
    ...p,
    activeGuides: ["main", released.id],
    checks: {
      "chest:1": true,
      "g:main:intro": true,
      ...Object.fromEntries(stepIds.map((id) => [stepTickId(released.id, id), true as const])),
    },
    shopping: {
      ...p.shopping,
      goals: [
        { id: "goal1", kind: "build", guideId: released.id, stepIds: [released.steps[3].id] },
        { id: "goal2", kind: "item", name: "Flour", qty: 2 },
      ],
    },
  };
  expect(untouched.id).not.toBe(released.id);
  return { profile, planId: released.id, stepIds };
}
const source = (id: string) => releasedPlan(id) ?? cataloguePlan(id);

describe("a profile saved by the first release", () => {
  test("refers to the plan it follows, and to nothing once it has its copy", () => {
    const { profile, planId } = releasedProfile();
    expect([...foreignGuideIds(profile)]).toEqual([planId]);
    expect(foreignGuideIds(adoptPlans(profile, source)).size).toBe(0);
    expect(foreignGuideIds(createProfile("fresh")).size).toBe(0);
  });

  test("gets a copy of the plan as released, with its ticks, switch and shopping goal", () => {
    const { profile, planId, stepIds } = releasedProfile();
    const next = adoptPlans(profile, source, () => "g-copy");
    const released = releasedPlan(planId)!;

    // One copy, of the plan in use only, with the released content.
    expect(next.guides).toHaveLength(1);
    const copy = next.guides[0];
    expect(copy).toMatchObject({ id: "g-copy", kind: "custom", title: released.guide.title });
    expect(copy.from).toEqual({ id: planId, version: released.version });
    expect(copy.steps).toEqual(released.guide.steps);

    // The switch, the step ticks and the build goal follow the copy; everything else is as it was.
    expect(next.activeGuides).toEqual(["main", "g-copy"]);
    expect(Object.keys(next.checks).sort()).toEqual(
      ["chest:1", "g:main:intro", ...stepIds.map((id) => stepTickId("g-copy", id))].sort(),
    );
    expect(next.shopping.goals).toEqual([
      { id: "goal1", kind: "build", guideId: "g-copy", stepIds: [released.guide.steps[3].id] },
      { id: "goal2", kind: "item", name: "Flour", qty: 2 },
    ]);
    expect(next.shopping.have).toBe(profile.shopping.have);

    // The built-in plan has changed since, so the copy is told about the newer version.
    expect(newerPlan(copy)?.id).toBe(planId);
  });

  test("a plan with only ticks, or only a shopping goal, is copied too but not switched on", () => {
    const { profile, planId } = releasedProfile();
    const ticksOnly = { ...profile, activeGuides: ["main"], shopping: createProfile("x").shopping };
    const a = adoptPlans(ticksOnly, source, () => "g-copy");
    expect(a.guides.map((g) => g.from?.id)).toEqual([planId]);
    expect(a.activeGuides).toEqual(["main"]);
    const goalOnly = { ...profile, activeGuides: ["main"], checks: {} };
    const b = adoptPlans(goalOnly, source, () => "g-copy");
    expect(b.guides.map((g) => g.from?.id)).toEqual([planId]);
  });

  test("copying happens once, and other profiles are left exactly as they are", () => {
    const { profile } = releasedProfile();
    const once = adoptPlans(profile, source);
    expect(adoptPlans(once, source)).toBe(once);
    const fresh = createProfile("fresh");
    expect(adoptPlans(fresh, source)).toBe(fresh);
    // A guide of the user's own, switched on and ticked, is not a plan to copy.
    const own = startedCopy(plan, "v", []);
    const mine = { ...fresh, guides: [own], activeGuides: ["main", own.id] };
    expect(adoptPlans(mine, source)).toBe(mine);
  });

  test("a guide id nothing is known about is left alone", () => {
    const fresh = createProfile("fresh");
    const odd: Profile = {
      ...fresh,
      activeGuides: ["main", "deleted-guide"],
      checks: { "g:deleted-guide:s1": true },
    };
    expect(adoptPlans(odd, source)).toBe(odd);
  });

  test("an export from that release is imported with the copies made", async () => {
    const { profile, planId, stepIds } = releasedProfile();
    const file = { app: "dark-chronicle-companion", version: STATE_VERSION, profiles: [profile] };
    const read = await readProfileImport(JSON.stringify(file));
    if (typeof read === "string") throw new Error(read);
    const imported = read.file.profiles[0];
    const copy = imported.guides[0];
    expect(copy.from?.id).toBe(planId);
    expect(imported.activeGuides).toEqual(["main", copy.id]);
    for (const id of stepIds) expect(imported.checks[stepTickId(copy.id, id)]).toBe(true);
    expect(Object.keys(imported.checks).some((k) => k.startsWith(`g:${planId}:`))).toBe(false);
  });
});
