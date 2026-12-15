// Started plans: a built-in plan is copied into the profile's plans when started, and profiles
// saved by the first release (plans followed in place) get a copy of each plan they were using
// before they are migrated.
import { beforeEach, describe, expect, test } from "vitest";
import { RETIRED_PLANS } from "./retired";
import { createProfile, STATE_VERSION } from "../../state/profiles";
import type { GuideV3, ProfileV3 } from "../../state/migrate/v3";
import { $profile, $state, readProfileImport, startPlan } from "../../state/store";
import { adoptPlans, foreignGuideIds } from "./adopt";
import { builtinPlanById, weaponGuides } from "../../plans/builtin";
import { planView } from "../../content/plan-view";
import { releasedPlan, releasedPlans } from "./released";
import { derivedFor } from "../view/use-derived";
import { stepTickId } from "../types";

const plan = [...builtinPlanById.values()][0];

describe("starting a plan", () => {
  beforeEach(() => {
    const p = createProfile("p");
    $state.set({ version: STATE_VERSION, activeProfile: p.id, profiles: { [p.id]: p } });
  });

  test("copies it into the profile's plans under a new id, followed and switched on", async () => {
    const id = await startPlan(plan.id);
    const p = $profile.get();
    expect(id).toBeDefined();
    expect(id).not.toBe(plan.id);
    const copy = p.plans.find((x) => x.id === id)!;
    expect(copy).toMatchObject({ title: plan.title, target: plan.target, steps: plan.steps });
    expect(p.followed).toContainEqual({ kind: "plan", id, on: true });
  });

  test("a second copy gets a number in its title", async () => {
    await startPlan(plan.id);
    const id = await startPlan(plan.id);
    expect($profile.get().plans.find((x) => x.id === id)!.title).toBe(`${plan.title} (2)`);
  });

  test("only the weapon plans are started; the story is followed as it is", async () => {
    expect(await startPlan("main")).toBeUndefined();
    expect($profile.get().plans).toEqual([]);
  });
});

describe("the released plans", () => {
  test("are the 33 plans of the first release, each still a built-in plan or retired", () => {
    expect(releasedPlans).toHaveLength(33);
    // A retired plan (the Earliest plans) is copied from its released content all the same.
    for (const g of releasedPlans)
      if (!RETIRED_PLANS[g.id]) expect(builtinPlanById.has(g.id), g.id).toBe(true);
    for (const [id, to] of Object.entries(RETIRED_PLANS)) {
      expect(releasedPlan(id), id).toBeDefined();
      expect(builtinPlanById.has(id), id).toBe(false);
      expect(builtinPlanById.has(to), to).toBe(true);
    }
  });

  test("simulate without errors", () => {
    for (const g of releasedPlans) {
      const d = derivedFor(g);
      expect([...d.errors, ...[...d.steps.values()].flatMap((s) => s.errors)], g.id).toEqual([]);
    }
  });

  test("today's built-in plans are shown as plans of their own", () => {
    for (const g of weaponGuides) {
      expect(g.kind, g.id).toBe("builtin");
      expect(g.tick, g.id).toBe(`p:${g.id}`);
    }
  });
});

/** A profile as the first release saved it (version 3): a built-in plan followed in place. */
function releasedProfile(): { profile: ProfileV3; planId: string; stepIds: string[] } {
  const released = releasedPlans.find((g) => g.id.startsWith("island-king-"))!;
  const stepIds = released.steps.slice(0, 3).map((s) => s.id);
  const { guides: _g, plans: _p, collections: _c, followed: _f, ...p } = createProfile("Old");
  const profile: ProfileV3 = {
    ...p,
    activeGuides: ["main", released.id],
    guides: [],
    checks: {
      "chest:1": true,
      ...Object.fromEntries(stepIds.map((id) => [`g:${released.id}:${id}`, true as const])),
    },
    shopping: {
      ...p.shopping,
      goals: [
        { id: "goal1", kind: "build", guideId: released.id, stepIds: [released.steps[3].id] },
        { id: "goal2", kind: "item", name: "Flour", qty: 2 },
      ],
    },
  };
  return { profile, planId: released.id, stepIds };
}
const source = (id: string) => {
  const released = releasedPlan(id);
  if (released) return released;
  const p = builtinPlanById.get(id);
  return p ? { guide: planView(p, "builtin") as GuideV3, version: "" } : undefined;
};

describe("a profile saved by the first release", () => {
  test("refers to the plan it follows, and to nothing once it has its copy", () => {
    const { profile, planId } = releasedProfile();
    expect([...foreignGuideIds(profile)]).toEqual([planId]);
    expect(foreignGuideIds(adoptPlans(profile, source)).size).toBe(0);
  });

  test("gets a copy of the plan as released, with its ticks, switch and shopping goal", () => {
    const { profile, planId, stepIds } = releasedProfile();
    const next = adoptPlans(profile, source, () => "g-copy");
    const released = releasedPlan(planId)!;
    expect(next.guides).toHaveLength(1);
    const copy = next.guides[0];
    expect(copy).toMatchObject({ id: "g-copy", kind: "custom", title: released.guide.title });
    expect(copy.steps).toEqual(released.guide.steps);
    expect(next.activeGuides).toEqual(["main", "g-copy"]);
    expect(Object.keys(next.checks).sort()).toEqual(
      ["chest:1", ...stepIds.map((id) => `g:g-copy:${id}`)].sort(),
    );
    expect(next.shopping.goals[0]).toMatchObject({ guideId: "g-copy" });
  });

  test("copying happens once, and a guide id nothing is known about is left alone", () => {
    const { profile } = releasedProfile();
    const once = adoptPlans(profile, source);
    expect(adoptPlans(once, source)).toBe(once);
    const odd: ProfileV3 = {
      ...profile,
      activeGuides: ["main", "deleted-guide"],
      checks: { "g:deleted-guide:s1": true },
      shopping: { ...profile.shopping, goals: [] },
    };
    expect(adoptPlans(odd, source)).toBe(odd);
  });

  test("an export from that release is imported with the copies made, then migrated", async () => {
    const { profile, planId, stepIds } = releasedProfile();
    const file = { app: "dark-chronicle-companion", version: 3, profiles: [profile] };
    const read = await readProfileImport(JSON.stringify(file));
    if (typeof read === "string") throw new Error(read);
    const imported = read.file.profiles[0];
    expect(imported.plans).toHaveLength(1);
    const copy = imported.plans[0];
    expect(copy.id).not.toBe(planId);
    expect(imported.followed).toEqual([
      { kind: "story", on: true },
      { kind: "plan", id: copy.id, on: true },
    ]);
    const view = planView(copy);
    for (const id of stepIds) expect(imported.checks[stepTickId(view, id)]).toBe(true);
    expect(Object.keys(imported.checks).some((k) => k.startsWith("g:"))).toBe(false);
    expect(imported.shopping.goals[0]).toMatchObject({ kind: "build", planId: copy.id });
  });
});
