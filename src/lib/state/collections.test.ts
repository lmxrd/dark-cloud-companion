// Collections: guides and plans followed together, one switch for all, a combined plan's plans
// placed from the collection's settings wherever it is shown.
import { beforeEach, describe, expect, test } from "vitest";
import { builtinPlanById, planVariant } from "../plans/builtin";
import { activeIds, ownRows, ownViews } from "../content/own";
import { planView } from "../content/plan-view";
import { fitPlans } from "../plans/combine/fit";
import { deriveBuild } from "../guide/derive";
import { stepTickId } from "../guide/types";
import { createProfile, STATE_VERSION, type Profile } from "./profiles";
import {
  $profile,
  $state,
  deleteCollection,
  deleteGuides,
  moveGuide,
  saveCollection,
  saveGuide,
  startPlan,
  toggleGuide,
} from "./store";

const plan = (target: string) =>
  [...builtinPlanById.values()].find(
    (p) => p.target === target && planVariant(p.id) === "balanced",
  )!;
const use = (p: Profile) =>
  $state.set({ version: STATE_VERSION, activeProfile: p.id, profiles: { [p.id]: p } });

describe("saving a combined plan", () => {
  let mine: string;
  beforeEach(async () => {
    use(createProfile("p"));
    // One plan the user follows (started, its first step ticked), one only built in.
    mine = (await startPlan(plan("island-king").id))!;
    const view = planView($profile.get().plans[0]);
    use({
      ...$profile.get(),
      checks: { "photo:x": true, [stepTickId(view, view.steps[0].id)]: true },
    });
  });

  const save = (planIds: string[], grinding = 0.3, replace?: string) =>
    saveCollection({
      name: "Two",
      planIds,
      combine: { mode: "fit", grinding, useLeftover: true },
      ...(replace ? { replace } : {}),
    });

  test("takes the user's own plan in as it is, ticks and all, and copies a built-in one", async () => {
    const id = await save([mine, plan("love").id]);
    const p = $profile.get();
    const c = p.collections.find((x) => x.id === id)!;
    expect(c.planIds[0]).toBe(mine);
    expect(c.planIds[1]).not.toBe(plan("love").id);
    expect(p.plans.map((x) => x.id)).toEqual(c.planIds);
    // The collection is followed in the plan's place, switched on.
    expect(p.followed).toEqual([
      { kind: "story", on: true },
      { kind: "collection", id, on: true },
    ]);
    expect(activeIds(p)).toEqual(["main", ...c.planIds]);
    const view = planView(p.plans[0]);
    expect(p.checks[stepTickId(view, view.steps[0].id)]).toBe(true);
  });

  test("stores the plans as they are; the collection places them where it is shown", async () => {
    const id = await save([mine, plan("love").id], 0);
    const p = $profile.get();
    const stored = p.plans.map((x) => planView(x));
    const shown = ownRows(p).find((r) => r.kind === "collection")!;
    if (shown.kind !== "collection") throw new Error();
    expect(shown.collection.id).toBe(id);
    expect(shown.views).toEqual(
      fitPlans(stored, { grinding: 0, useLeftover: true }).map((v) => ({
        ...v,
        collection: { id, name: "Two" },
      })),
    );
    // Placed again from the same plans and settings, the same: ticks stay on their steps.
    expect(ownViews(p)).toEqual(ownViews(p));
  });

  test("holds the user's guides too, followed with it, and can keep its plans as written", async () => {
    const guide = { id: "my-notes", title: "My notes", notes: [] };
    const before = $profile.get();
    use({
      ...before,
      guides: [guide],
      followed: [...before.followed, { kind: "guide", id: guide.id, on: true }],
    });
    const id = await saveCollection({
      name: "Notes and Island King",
      guideIds: [guide.id, "not-mine"],
      planIds: [mine],
      combine: { mode: "as-is" },
    });
    const p = $profile.get();
    expect(p.collections[0]).toMatchObject({
      id,
      guideIds: [guide.id],
      planIds: [mine],
      combine: { mode: "as-is" },
    });
    // Neither the guide nor the plan is followed on its own any more: the collection is.
    expect(p.followed).toEqual([
      { kind: "story", on: true },
      { kind: "collection", id, on: true },
    ]);
    expect(activeIds(p)).toEqual(expect.arrayContaining([guide.id, mine]));
  });

  test("editing it keeps its id, its place and its progress", async () => {
    const id = await save([mine, plan("love").id]);
    const again = await save([mine], 1, id);
    expect(again).toBe(id);
    const p = $profile.get();
    expect(p.collections).toHaveLength(1);
    expect(p.collections[0]).toMatchObject({ id, planIds: [mine], combine: { grinding: 1 } });
    expect(p.followed).toEqual([
      { kind: "story", on: true },
      { kind: "collection", id, on: true },
    ]);
  });

  test("one switch for all; deleting it keeps its plans, followed on their own", async () => {
    const id = await save([mine, plan("love").id]);
    toggleGuide(id, false);
    expect(activeIds($profile.get())).toEqual(["main"]);
    // A plan of it switches it too.
    toggleGuide(mine, true);
    expect(activeIds($profile.get())).toContain(mine);
    const planIds = $profile.get().collections[0].planIds;
    deleteCollection(id);
    const p = $profile.get();
    expect(p.collections).toEqual([]);
    expect(p.plans.map((x) => x.id)).toEqual(planIds);
    expect(p.followed).toEqual([
      { kind: "story", on: true },
      ...planIds.map((pid) => ({ kind: "plan", id: pid, on: true })),
    ]);
  });

  test("deleting a plan drops it from the collection with its ticks and shopping goals", async () => {
    await save([mine, plan("love").id]);
    const p0 = $profile.get();
    use({
      ...p0,
      shopping: {
        ...p0.shopping,
        goals: [{ id: "g", kind: "build", planId: mine, stepIds: [p0.plans[0].steps[0].id] }],
      },
    });
    deleteGuides([mine]);
    const p = $profile.get();
    expect(p.collections[0].planIds).not.toContain(mine);
    expect(p.shopping.goals).toEqual([]);
    expect(Object.keys(p.checks)).toEqual(["photo:x"]);
  });

  test("the story moves among the rows", () => {
    moveGuide("main", 1);
    expect($profile.get().followed).toEqual([
      { kind: "plan", id: mine, on: true },
      { kind: "story", on: true },
    ]);
  });
});

describe("fitting plans", () => {
  test("with plenty of grinding, every plan builds what it builds alone", () => {
    const own = ["island-king", "love", "grade-zero"].map((t) => planView(plan(t)));
    const free = fitPlans(own, { grinding: 100, useLeftover: false });
    for (const [i, guide] of free.entries()) {
      for (const s of guide.steps)
        expect(s.sinceChapterId, `${guide.title} ${s.id}`).toBeUndefined();
      const a = deriveBuild(own[i]);
      const b = deriveBuild(guide);
      const sorted = (f: typeof a.final) => f && { ...f, abilities: [...f.abilities].sort() };
      expect(sorted(b.final)).toEqual(sorted(a.final));
      expect([b.total.abs, b.total.gilda]).toEqual([a.total.abs, a.total.gilda]);
    }
  });

  test("on no grinding steps wait, each knowing from when it can be done", () => {
    const own = ["island-king", "love", "grade-zero"].map((t) => planView(plan(t)));
    const strict = fitPlans(own, { grinding: 0, useLeftover: false });
    const moved = strict.flatMap((g) => g.steps).filter((s) => s.sinceChapterId);
    expect(moved.length).toBeGreaterThan(0);
    for (const s of moved) expect(Number(s.sinceChapterId)).toBeLessThan(Number(s.chapterId));
  });
});

describe("saving a plan without its weapon build", () => {
  test("makes it a guide in its place: one thing under the id, followed and collected as before", async () => {
    use(createProfile("p"));
    const id = (await startPlan(plan("island-king").id))!;
    const cid = await saveCollection({ name: "C", planIds: [id], combine: { mode: "as-is" } });
    const view = planView($profile.get().plans[0]);
    const { build: _b, ...rest } = view;
    saveGuide({
      ...rest,
      source: "guide",
      steps: [{ id: "n", title: "A note", notes: "", entries: [] }],
    });
    const p = $profile.get();
    expect(p.plans).toEqual([]);
    expect(p.guides.map((g) => g.id)).toEqual([id]);
    expect(p.collections[0]).toMatchObject({ id: cid, guideIds: [id], planIds: [] });
    expect(Object.keys(p.checks).some((k) => k.startsWith(`p:${id}:`))).toBe(false);
  });
});
