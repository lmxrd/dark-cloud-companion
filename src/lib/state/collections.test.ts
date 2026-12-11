// Saving a combined plan as a collection: what happens to the plans it was made from.
import { beforeEach, describe, expect, test } from "vitest";
import { planVariant, planVersion, weaponGuides } from "../plans/builtin";
import { combinedCopies, combinePlans } from "../plans/combine/combined";
import { deriveBuild } from "../guide/derive";
import { startedCopy } from "../guide/edit/ops";
import { stepTickId, type Guide } from "../guide/types";
import { createProfile, STATE_VERSION, type Profile } from "./profiles";
import { $profile, $state, deleteGuides, saveCollection } from "./store";

const plan = (target: string) =>
  weaponGuides.find((g) => g.id.startsWith(`${target}-`) && planVariant(g.id) === "balanced")!;
const use = (p: Profile) =>
  $state.set({ version: STATE_VERSION, activeProfile: p.id, profiles: { [p.id]: p } });
/** The plans to save, as the Combine tab makes them (`replace`: the collection they take the place of). */
const copiesOf = (guides: Guide[], name: string, buffer = 0.3, replace?: string) =>
  combinedCopies(combinePlans(guides, { buffer }), {
    name,
    taken: $profile
      .get()
      .guides.filter((g) => !replace || g.collection?.id !== replace)
      .map((g) => g.title),
    versionOf: (g) => planVersion(g.id),
  });

describe("saving a combined plan", () => {
  let mine: Guide;
  beforeEach(() => {
    // One plan the user follows (started, two steps ticked, on the dashboard), one only built in.
    mine = startedCopy(plan("island-king"), planVersion(plan("island-king").id)!, []);
    use({
      ...createProfile("p"),
      guides: [mine],
      activeGuides: ["main", mine.id],
      checks: {
        "photo:x": true,
        [stepTickId(mine.id, mine.steps[0].id)]: true,
        [stepTickId(mine.id, mine.steps[1].id)]: true,
      },
    });
  });

  test("a plan of the user's own hands its ticks and its place on the dashboard to its copy", () => {
    const copies = copiesOf([mine, plan("love")], "Two");
    saveCollection(copies);
    const p = $profile.get();
    const [king, love] = copies.map((c) => c.guide);
    // The original is kept, but no longer on the dashboard: its copy is, and the built-in one's isn't.
    expect(p.guides.map((g) => g.id)).toEqual([mine.id, king.id, love.id]);
    expect(p.activeGuides).toEqual(["main", king.id]);
    expect(p.checks[stepTickId(king.id, mine.steps[0].id)]).toBe(true);
    expect(p.checks[stepTickId(king.id, mine.steps[1].id)]).toBe(true);
    expect(p.checks["photo:x"]).toBe(true);
    // The original keeps its own ticks.
    expect(p.checks[stepTickId(mine.id, mine.steps[0].id)]).toBe(true);
  });

  test("fitting a collection again puts the new plans in its place, progress and all", () => {
    saveCollection(copiesOf([mine, plan("love")], "Two"));
    const first = $profile.get().guides.filter((g) => g.collection);
    const id = first[0].collection!.id;
    // Combined again with more grinding accepted.
    const again = copiesOf(first, "Two", 1, id);
    saveCollection(again, { replace: id });
    const p = $profile.get();
    const now = p.guides.filter((g) => g.collection);
    expect(now.map((g) => g.id)).toEqual(again.map((c) => c.guide.id));
    expect(now.every((g) => g.collection!.id !== id)).toBe(true);
    expect(p.guides.map((g) => g.id)).toEqual([mine.id, ...now.map((g) => g.id)]);
    // Still on the dashboard, with the ticked steps, and nothing left of the old collection.
    expect(p.activeGuides).toEqual(["main", now[0].id]);
    expect(p.checks[stepTickId(now[0].id, mine.steps[0].id)]).toBe(true);
    for (const old of first)
      expect(Object.keys(p.checks).some((k) => k.startsWith(`g:${old.id}:`))).toBe(false);
    // Titles are taken from the plans, not numbered up each time.
    expect(now.map((g) => g.title)).toEqual(first.map((g) => g.title));
  });

  test("a shopping goal follows its plan when the collection is fitted again, and goes with a deleted guide", () => {
    saveCollection(copiesOf([mine, plan("love")], "Two"));
    const first = $profile.get().guides.filter((g) => g.collection);
    const id = first[0].collection!.id;
    const goalOn = (g: Guide) => ({
      id: `goal-${g.id}`,
      kind: "build" as const,
      guideId: g.id,
      stepIds: [g.steps[0].id],
    });
    const item = { id: "i", kind: "item" as const, name: "Gunpowder", qty: 1 };
    const p0 = $profile.get();
    use({ ...p0, shopping: { ...p0.shopping, goals: [item, goalOn(mine), goalOn(first[0])] } });
    const again = copiesOf(first, "Two", 1, id);
    saveCollection(again, { replace: id });
    const goals = () => $profile.get().shopping.goals;
    expect(goals().map((g) => (g.kind === "build" ? g.guideId : g.name))).toEqual([
      "Gunpowder",
      mine.id,
      again[0].guide.id,
    ]);
    deleteGuides(again.map((c) => c.guide.id));
    expect(goals().map((g) => (g.kind === "build" ? g.guideId : g.name))).toEqual([
      "Gunpowder",
      mine.id,
    ]);
  });

  test("fitting again starts from when a step can be done, not from where it was put", () => {
    // On no grinding steps wait; with plenty, the same plans go back to their own chapters.
    const strict = copiesOf([plan("island-king"), plan("love"), plan("grade-zero")], "Three", 0);
    const moved = strict.flatMap((c) => c.guide.steps).filter((s) => s.sinceChapterId);
    expect(moved.length).toBeGreaterThan(0);
    for (const s of moved) expect(Number(s.sinceChapterId)).toBeLessThan(Number(s.chapterId));
    const free = combinedCopies(
      combinePlans(
        strict.map((c) => c.guide),
        { buffer: 100 },
      ),
      { name: "Three", taken: [] },
    );
    const own = [plan("island-king"), plan("love"), plan("grade-zero")];
    for (const [i, { guide }] of free.entries()) {
      // Nothing waits any more: no step is later than it can be done.
      for (const s of guide.steps)
        expect(s.sinceChapterId, `${guide.title} ${s.id}`).toBeUndefined();
      // The same build as the plan it started as. (Steps that were put together while they
      // waited stay together, so there can be fewer of them.)
      expect(guide.steps.length).toBeLessThanOrEqual(own[i].steps.length);
      const a = deriveBuild(own[i]);
      const b = deriveBuild(guide);
      // (The abilities in any order: a coin placed later adds its ability later.)
      const sorted = (f: typeof a.final) => f && { ...f, abilities: [...f.abilities].sort() };
      expect(sorted(b.final)).toEqual(sorted(a.final));
      expect([b.total.abs, b.total.gilda]).toEqual([a.total.abs, a.total.gilda]);
    }
  });
});
